import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { QueryPlan } from '@eara/core';
import type { ModelCallLog } from '@eara/llm';
import type { RunOutput } from '../runner/run.ts';
import { resultsPrefix } from './baseline.ts';
import { isCorrect, leaksIn, type Metric, type QuestionRun, scoresOf } from './metrics.ts';

// The fixtures are invented, so printing answers and retrieved items here is fine:
// it's what makes a failing question debuggable. Never point this at real data.

/** The search plan in one line, only the parts that are set: what a search miss is debugged from. */
export function describePlan(plan: QueryPlan | null): string {
  if (plan === null) return 'none';
  const list = (label: string, values: readonly string[]) =>
    values.length === 0 ? [] : [`${label} ${values.join(', ')}`];
  const { asOf, from, to } = plan.timeRef;
  return [
    `search "${plan.searchText}"`,
    ...list('entities', plan.entities),
    ...list('people', plan.people),
    ...list('conversations', plan.conversations),
    ...list('kinds', plan.kinds),
    ...(asOf === undefined ? [] : [`as of ${asOf}`]),
    ...(from === undefined ? [] : [`from ${from}`]),
    ...(to === undefined ? [] : [`to ${to}`]),
    ...(plan.wantsHistory ? ['history'] : []),
    ...(plan.wantsWording ? ['wording'] : []),
  ].join(' · ');
}

export interface Usage {
  calls: number;
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
  costUsd: number;
}

function usageOf(calls: readonly ModelCallLog[]): Usage {
  return calls.reduce<Usage>(
    (sum, call) => ({
      calls: sum.calls + 1,
      inputTokens: sum.inputTokens + call.inputTokens,
      cachedInputTokens: sum.cachedInputTokens + call.cachedInputTokens,
      outputTokens: sum.outputTokens + call.outputTokens,
      costUsd: sum.costUsd + (call.costUsd ?? 0),
    }),
    { calls: 0, inputTokens: 0, cachedInputTokens: 0, outputTokens: 0, costUsd: 0 },
  );
}

/** Per model task (extract, resolve, answer, ...): where the money goes. */
export function usageByTask(calls: readonly ModelCallLog[]): Record<string, Usage> {
  const tasks = [...new Set(calls.map((call) => call.task))];
  return Object.fromEntries(
    tasks.map((task) => [task, usageOf(calls.filter((call) => call.task === task))]),
  );
}

const formatValue = (metric: Metric) => {
  if (metric.value === null) return 'n/a';
  if (metric.name.includes('(ms)') || metric.name === 'leaks') return String(metric.value);
  if (metric.name.includes('per question')) return metric.value.toFixed(2);
  return `${(metric.value * 100).toFixed(1)}%`;
};

/** The metric table alone: each row's value, target and result. */
export function printMetrics(table: readonly Metric[]): void {
  console.log('\nmetric                 value      target             result');
  for (const metric of table) {
    const result = metric.passed === null ? '' : metric.passed ? 'PASS' : 'FAIL';
    console.log(
      `${metric.name.padEnd(22)} ${formatValue(metric).padEnd(10)} ${metric.target.padEnd(18)} ${result}`,
    );
  }
}

export function printReport(output: RunOutput, table: readonly Metric[]): void {
  printMetrics(table);
  console.log(
    output.ingest.reused
      ? `ingest  reused snapshot ${output.ingest.key} (no model calls; --fresh to redo)`
      : `ingest  ran and saved snapshot ${output.ingest.key}`,
  );
  for (const [phase, calls] of Object.entries(output.modelCalls)) {
    const usage = usageOf(calls);
    console.log(
      `${phase.padEnd(7)} ${usage.calls} calls, ${usage.inputTokens} in (${usage.cachedInputTokens} cached) / ${usage.outputTokens} out tokens, $${usage.costUsd.toFixed(4)}`,
    );
  }
  const allCalls = Object.values(output.modelCalls).flat();
  for (const [task, usage] of Object.entries(usageByTask(allCalls))) {
    console.log(
      `  ${task.padEnd(13)} ${usage.calls} calls, ${usage.inputTokens} in (${usage.cachedInputTokens} cached) / ${usage.outputTokens} out, $${usage.costUsd.toFixed(4)}`,
    );
  }
  if (output.runs.length > 0) {
    const perQuestion = usageOf(output.modelCalls.ask).costUsd / output.runs.length;
    console.log(`ask cost per question: $${perQuestion.toFixed(5)}`);
  }

  for (const run of output.runs) {
    if (!isCorrect(run) || leaksIn(run).length > 0) printFailure(run);
  }
  for (const meeting of output.recall ?? []) {
    console.log(`recall ${meeting.meeting}: ${meeting.found.length}/${meeting.labels}`);
  }
}

function printFailure(run: QuestionRun): void {
  const { question } = run;
  console.log(`\n✗ ${question.id} [${question.tags.join(', ')}] asked by ${question.askedBy}`);
  console.log(`  Q: ${question.question}${question.asOf ? ` (as of ${question.asOf})` : ''}`);
  console.log(
    `  expected: ${question.expected.abstain === true ? 'abstain' : question.expected.reference}`,
  );
  console.log(`  got${run.abstained ? ' (abstained)' : ''}: ${run.answer}`);
  if (run.judged) {
    console.log(
      `  judge: ${run.judged.correct.verdict ? 'correct' : 'wrong'}: ${run.judged.correct.reason}`,
    );
  }
  for (const claim of run.judged?.faithful.unsupported ?? []) {
    console.log(`  unsupported: ${claim}`);
  }
  console.log(`  plan: ${describePlan(run.plan)}`);
  const scores = scoresOf(run);
  if (scores !== null) {
    const rank = scores.reciprocalRank === 0 ? 'none' : String(1 / scores.reciprocalRank);
    console.log(`  recall@10 ${(scores.recall[10] * 100).toFixed(0)}%, first relevant at ${rank}`);
  }
  for (const leak of leaksIn(run)) console.log(`  LEAK: ${leak}`);
  console.log(`  cited: ${run.citedMeetings.join(', ') || 'nothing'}`);
  for (const item of run.shown)
    console.log(`  shown [${item.meetings.join(',')}] ${item.firstLine}`);
}

function commitSha(): string {
  try {
    return execFileSync('git', ['rev-parse', '--short', 'HEAD'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    // Not a git checkout (or no commits yet): the timestamp alone names the run.
    return 'nogit';
  }
}

export function saveResults(
  company: string,
  output: RunOutput,
  table: readonly Metric[],
  versions: Record<string, string>,
): string {
  const dir = join(import.meta.dirname, '../../results');
  mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const file = join(dir, `${resultsPrefix('memory', company)}${stamp}-${commitSha()}.json`);
  const usage = Object.fromEntries(
    Object.entries(output.modelCalls).map(([phase, calls]) => [phase, usageOf(calls)]),
  );
  const runs = output.runs.map((run) => ({
    ...run,
    attended: [...run.attended],
    correct: isCorrect(run),
    leaks: leaksIn(run),
    retrieval: scoresOf(run),
  }));
  const byTask = usageByTask(Object.values(output.modelCalls).flat());
  const body = {
    versions,
    metrics: table,
    usage,
    usageByTask: byTask,
    recall: output.recall,
    runs,
  };
  writeFileSync(file, `${JSON.stringify(body, null, 2)}\n`);
  return file;
}
