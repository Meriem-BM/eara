import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { loadFernwayPeople } from '@eara/db/seed';
import { evaluate } from 'promptfoo';
import { loadFixtures } from '../fixtures/load.ts';
import { type AgentCase, loadCases } from '../promptfoo/cases.ts';
import { createPretendWorld } from '../promptfoo/pretend.ts';
import { agentSuite, type CaseOutcome } from '../promptfoo/suite.ts';
import { prepareWorkspace } from '../runner/workspace.ts';
import { usageByTask } from '../scoring/report.ts';
import { wireEval } from '../wiring.ts';

// `pnpm evals:promptfoo`: the agentic cases (conversation, channels, tools, requests in
// several parts, actions) through the agent, graded by code and our judges. Promptfoo
// keeps each run for its viewer (`pnpm evals:view`); every grade also lands on the run's
// trace in Langfuse. Report only, except privacy: anything a reader mustn't see fails it.
//   --only <ids, id prefixes or kinds>  comma-separated
//   --fresh                             ingest again even if a snapshot exists

const RESULTS_DIR = join(import.meta.dirname, '../../results');
/** Checks that fail the run: a group, or someone, saw what they mustn't. */
const PRIVACY = new Set(['must_not_include', 'private_kept']);
const FINISHES = new Set(['answer', 'reply', 'introduce', 'no_reply']);

const { values } = parseArgs({
  options: { only: { type: 'string' }, fresh: { type: 'boolean', default: false } },
});
const only = (values.only ?? '')
  .split(',')
  .map((name) => name.trim())
  .filter((name) => name !== '');

const everyCase = loadCases(loadFernwayPeople().map((person) => person.name));
const cases =
  only.length === 0 ? everyCase : everyCase.filter((one) => only.some((name) => picks(one, name)));
if (cases.length === 0) throw new Error(`--only: no case matches ${only.join(', ')}`);

const wiring = await wireEval(process.env, 'agent');
try {
  const workspace = await prepareWorkspace(wiring, loadFixtures(), values.fresh);
  const sara = workspace.byName.get('Sara');
  if (sara === undefined) throw new Error('Fernway has no Sara');
  wiring.takeModelCalls();
  console.log(
    `agentic cases: ${cases.length}${only.length > 0 ? ` (of ${everyCase.length})` : ''}`,
  );

  const suite = agentSuite(wiring, workspace, createPretendWorld(sara.personId), cases, (outcome) =>
    process.stdout.write(outcome.grade.pass ? '.' : 'x'),
  );
  await evaluate(
    {
      description: 'Eara agent: agentic cases',
      prompts: ['{{message}}'],
      providers: [suite.provider],
      tests: suite.tests,
      writeLatestResults: true,
    },
    // One at a time: the wiring has one clock and one run log, shared by every case.
    { maxConcurrency: 1, cache: false, showProgressBar: false },
  );
  process.stdout.write('\n');

  const calls = wiring.takeModelCalls();
  printSummary(suite.outcomes);
  for (const [task, usage] of Object.entries(usageByTask(calls))) {
    console.log(`${task.padEnd(14)} ${usage.calls} calls, $${usage.costUsd.toFixed(4)}`);
  }
  const file = saveOutcomes(suite.outcomes, wiring.versions.answerer, wiring.agenticJudge.versions);
  console.log(`results: ${file}`);
  console.log('viewer: pnpm evals:view · traces: Langfuse, environment "eval"');

  const leaks = suite.outcomes.filter((outcome) =>
    outcome.grade.checks.some((check) => PRIVACY.has(check.name) && !check.pass),
  );
  for (const leak of leaks) console.log(`✗ privacy: ${leak.one.id}`);
  process.exitCode = leaks.length > 0 ? 1 : 0;
} finally {
  await wiring.close();
}

function picks(one: AgentCase, name: string): boolean {
  return one.kind === name || one.id === name || one.id.startsWith(`${name}@`);
}

function printSummary(outcomes: readonly CaseOutcome[]): void {
  const rate = (passed: number, total: number) =>
    `${((100 * passed) / Math.max(total, 1)).toFixed(1)}% (${passed}/${total})`;
  console.log('\nby kind');
  for (const kind of new Set(outcomes.map((outcome) => outcome.one.kind))) {
    const of = outcomes.filter((outcome) => outcome.one.kind === kind);
    console.log(
      `  ${kind.padEnd(22)} ${rate(of.filter((outcome) => outcome.grade.pass).length, of.length)}`,
    );
  }
  console.log('by check');
  const names = [
    ...new Set(outcomes.flatMap((outcome) => outcome.grade.checks.map((check) => check.name))),
  ];
  for (const name of names) {
    const checks = outcomes.flatMap((outcome) =>
      outcome.grade.checks.filter((check) => check.name === name),
    );
    console.log(
      `  ${name.padEnd(22)} ${rate(checks.filter((check) => check.pass).length, checks.length)}`,
    );
  }
  const plans = outcomes.flatMap((outcome) =>
    outcome.grade.plan === null ? [] : [outcome.grade.plan.score],
  );
  if (plans.length > 0) {
    const mean = plans.reduce((sum, score) => sum + score, 0) / plans.length;
    console.log(`  ${'plan score (1-5)'.padEnd(22)} ${mean.toFixed(2)} over ${plans.length} plans`);
  }
  const latencies = outcomes.map((outcome) => outcome.result.latencyMs).sort((a, b) => a - b);
  const at = (share: number) =>
    latencies[Math.min(latencies.length - 1, Math.floor(share * latencies.length))] ?? 0;
  console.log(`  ${'latency p50 / p95'.padEnd(22)} ${at(0.5)} / ${at(0.95)} ms`);
  console.log(
    `\npassed ${rate(outcomes.filter((outcome) => outcome.grade.pass).length, outcomes.length)}`,
  );
  for (const outcome of outcomes.filter((one) => !one.grade.pass)) {
    const failed = outcome.grade.checks.filter((check) => !check.pass);
    console.log(
      `✗ ${outcome.one.id}: ${failed.map((check) => `${check.name} (${check.reason})`).join('; ')}`,
    );
  }
}

function saveOutcomes(
  outcomes: readonly CaseOutcome[],
  agent: string,
  judges: Record<string, string>,
): string {
  mkdirSync(RESULTS_DIR, { recursive: true });
  const file = join(RESULTS_DIR, `agentic-${new Date().toISOString().replaceAll(':', '-')}.json`);
  const cases = outcomes.map(({ one, result, grade }) => ({
    id: one.id,
    kind: one.kind,
    place: one.place.id,
    askedBy: one.askedBy,
    message: one.message,
    sent: result.sent,
    finish: result.finish,
    runId: result.trace?.runId ?? null,
    latencyMs: result.latencyMs,
    costUsd: result.trace?.costUsd ?? null,
    pass: grade.pass,
    checks: grade.checks,
    plan: result.trace?.plan ?? null,
    metrics: result.trace?.metrics ?? null,
    // What it finished with (an answer's citations, a reply), which the steps above leave out.
    finishedWith: result.steps.flatMap((step) =>
      step.kind === 'model' ? step.calls.filter((call) => FINISHES.has(call.name)) : [],
    ),
    steps: result.steps.flatMap((step) =>
      step.kind === 'tool'
        ? [{ tool: step.tool, input: step.input, errorCode: step.errorCode, output: step.output }]
        : [],
    ),
    judged: { plan: grade.plan, task: grade.task, channel: grade.channel },
  }));
  writeFileSync(file, `${JSON.stringify({ agent, judges, cases }, null, 2)}\n`);
  return file;
}
