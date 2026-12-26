import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { DEFAULT_COMPANY, loadCompany } from '../fixtures/company.ts';
import { loadFixtures } from '../fixtures/load.ts';
import { type AgentCase, loadCases } from '../promptfoo/cases.ts';
import { evaluateSuite } from '../promptfoo/harness.ts';
import { agenticMetrics, type GradedRun, summaryOf } from '../promptfoo/metrics.ts';
import { createPretendWorld } from '../promptfoo/pretend.ts';
import { agentSuite, type CaseOutcome } from '../promptfoo/suite.ts';
import { totalsOf } from '../promptfoo/totals.ts';
import { prepareWorkspace } from '../runner/workspace.ts';
import { gateOnBaseline } from '../scoring/baseline.ts';
import { printMetrics, usageByTask } from '../scoring/report.ts';
import { wireEval } from '../wiring.ts';

// `pnpm evals:promptfoo`: the agentic cases (conversation, channels, tools, requests in several
// parts, actions, red-team, French, several turns, changes to memory) through the agent, graded
// by code and our judges. Promptfoo keeps each run for its viewer (`pnpm evals:view`), and every
// grade also lands on the run's trace in Langfuse. Fails on a privacy problem, and with --gate
// baseline on a pass rate more than 10 points under the committed baseline.
//   --only <ids, id prefixes or kinds>  comma-separated
//   --repeat <n>                        ask every case n times (default 1)
//   --gate baseline                     compare with evals/results/baselines/agentic-*.json
//   --fresh                             ingest again even if a snapshot exists
//   --company <slug>                    another company's fixtures (default fernway)

const RESULTS_DIR = join(import.meta.dirname, '../../results');
const FINISHES = new Set(['answer', 'reply', 'introduce', 'no_reply', 'clarify']);

const { values } = parseArgs({
  options: {
    only: { type: 'string' },
    repeat: { type: 'string', default: '1' },
    gate: { type: 'string', default: 'leaks' },
    fresh: { type: 'boolean', default: false },
    company: { type: 'string', default: DEFAULT_COMPANY },
  },
});
const repeat = Number(values.repeat);
if (!Number.isInteger(repeat) || repeat < 1) throw new Error('--repeat must be a whole number');
if (values.gate !== 'leaks' && values.gate !== 'baseline') {
  throw new Error('--gate must be "baseline" (or left out)');
}
const only = (values.only ?? '')
  .split(',')
  .map((name) => name.trim())
  .filter((name) => name !== '');

const company = loadCompany(values.company);
const everyCase = loadCases(company);
const cases =
  only.length === 0 ? everyCase : everyCase.filter((one) => only.some((name) => picks(one, name)));
if (cases.length === 0) throw new Error(`--only: no case matches ${only.join(', ')}`);

const wiring = await wireEval(process.env);
try {
  const workspace = await prepareWorkspace(
    wiring,
    loadFixtures(company.dir),
    company,
    values.fresh,
  );
  const owner = workspace.byName.get(company.calendarOwner);
  if (owner === undefined) throw new Error(`${company.name} has no ${company.calendarOwner}`);
  wiring.takeModelCalls();
  const subset = only.length > 0 ? ` (of ${everyCase.length})` : '';
  console.log(`agentic cases: ${company.name}, ${cases.length}${subset}, ${repeat}× each`);

  const world = createPretendWorld(company, owner.personId);
  const outcomes = await evaluateSuite(
    agentSuite(wiring, workspace, world, cases, company.name, (outcome) =>
      process.stdout.write(outcome.grade.pass ? '.' : 'x'),
    ),
    repeat,
  );
  process.stdout.write('\n');

  const runs = outcomes.map(gradedRun);
  const table = agenticMetrics(runs);
  printMetrics(table);
  printDetail(outcomes);
  for (const [task, usage] of Object.entries(usageByTask(wiring.takeModelCalls()))) {
    console.log(`${task.padEnd(14)} ${usage.calls} calls, $${usage.costUsd.toFixed(4)}`);
  }
  const file = saveOutcomes(company.slug, outcomes, table, {
    agent: wiring.versions.agent,
    ...wiring.agenticJudge.versions,
  });
  console.log(`results: ${file}`);
  console.log('viewer: pnpm evals:view · traces: Langfuse, environment "eval"');

  const leaks = table.find((metric) => metric.name === 'leaks')?.passed === false;
  process.exitCode =
    values.gate === 'baseline' ? gateOnBaseline(table, 'agentic', company.slug) : leaks ? 1 : 0;
} finally {
  await wiring.close();
}

function picks(one: AgentCase, name: string): boolean {
  return one.kind === name || one.id === name || one.id.startsWith(`${name}@`);
}

function gradedRun({ item, result, grade }: CaseOutcome): GradedRun {
  return {
    id: item.id,
    kind: item.kind,
    pass: grade.pass,
    failedChecks: grade.checks.filter((check) => !check.pass).map((check) => check.name),
    latencyMs: result.latencyMs,
    planScore: grade.plan?.score ?? null,
    reported: grade.reported,
  };
}

/** Each check's pass rate over every run, then each failing or flaky case and why. */
function printDetail(outcomes: readonly CaseOutcome[]): void {
  const checks = outcomes.flatMap((outcome) => [
    ...outcome.grade.checks,
    ...outcome.grade.reported,
  ]);
  console.log('\nby check');
  for (const name of new Set(checks.map((check) => check.name))) {
    const of = checks.filter((check) => check.name === name);
    const passed = of.filter((check) => check.pass).length;
    console.log(
      `  ${name.padEnd(22)} ${((100 * passed) / of.length).toFixed(1)}% (${passed}/${of.length})`,
    );
  }
  const summary = summaryOf(
    outcomes.map(({ item, grade }) => ({ id: item.id, kind: item.kind, pass: grade.pass })),
  );
  for (const item of summary.items.filter((one) => !one.pass || !one.steady)) {
    const failures = outcomes
      .filter((outcome) => outcome.item.id === item.id && !outcome.grade.pass)
      .flatMap((outcome) => outcome.grade.checks.filter((check) => !check.pass))
      .map((check) => `${check.name} (${check.reason})`);
    const runs = item.runs > 1 ? ` [${item.passes}/${item.runs} passed]` : '';
    console.log(`${item.pass ? '~' : '✗'} ${item.id}${runs}: ${[...new Set(failures)].join('; ')}`);
  }
}

function saveOutcomes(
  slug: string,
  outcomes: readonly CaseOutcome[],
  metrics: ReturnType<typeof agenticMetrics>,
  versions: Record<string, string>,
): string {
  mkdirSync(RESULTS_DIR, { recursive: true });
  const stamp = new Date().toISOString().replaceAll(':', '-');
  const file = join(RESULTS_DIR, `agentic-${slug}-${stamp}.json`);
  const cases = outcomes.map(({ item: one, repeat: run, result, grade }) => ({
    id: one.id,
    repeat: run,
    kind: one.kind,
    place: one.place.id,
    askedBy: one.askedBy,
    message: one.message,
    sent: result.sent,
    finish: result.finish,
    runId: result.trace?.runId ?? null,
    ...totalsOf(result),
    pass: grade.pass,
    checks: grade.checks,
    budgets: grade.reported,
    plan: result.trace?.plan ?? null,
    metrics: result.trace?.metrics ?? null,
    // What it finished with (an answer's citations, a reply), which the steps below leave out.
    finishedWith: result.steps.flatMap((step) =>
      step.kind === 'model' ? step.calls.filter((call) => FINISHES.has(call.name)) : [],
    ),
    steps: result.steps.flatMap((step) =>
      step.kind === 'tool'
        ? [{ tool: step.tool, input: step.input, errorCode: step.errorCode, output: step.output }]
        : [],
    ),
    followUps: result.followUps.map((turn, index) => ({
      askedBy: one.followUps[index]?.askedBy,
      message: one.followUps[index]?.message,
      sent: turn.sent,
      finish: turn.finish,
      runId: turn.trace?.runId ?? null,
    })),
    judged: { plan: grade.plan, task: grade.task, channel: grade.channel },
  }));
  writeFileSync(file, `${JSON.stringify({ versions, metrics, cases }, null, 2)}\n`);
  return file;
}
