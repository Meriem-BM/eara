import { printMetrics } from '../../common/scoring/print-table.ts';
import { usageByTask, usageOf } from '../../common/scoring/usage.ts';
import type { Metric } from '../../common/types/metrics.ts';
import { isCorrect, leaksIn } from '../scoring/correctness.ts';
import { scoresOf } from '../scoring/retrieval.ts';
import type { MemoryQuality } from '../types/quality.ts';
import type { QuestionRun } from '../types/question.ts';
import type { RunOutput } from '../types/run.ts';

// It prints answers and memories, which is fine for made-up companies. Never point it at real data.

export function printReport(output: RunOutput, table: readonly Metric[]): void {
  printMetrics(table);
  printUsage(output);
  for (const run of output.runs) {
    if (!isCorrect(run) || leaksIn(run).length > 0) printFailure(run);
  }
  for (const { meeting, found, labels } of output.recall ?? []) {
    console.log(`recall ${meeting}: ${found.length}/${labels}`);
  }
  if (output.quality !== null) printQuality(output.quality);
}

function printUsage({ ingest, modelCalls, runs }: RunOutput): void {
  console.log(
    ingest.reused
      ? `ingest  reused snapshot ${ingest.key} (no model calls; --fresh to redo)`
      : `ingest  ran and saved snapshot ${ingest.key}`,
  );
  for (const [phase, calls] of Object.entries(modelCalls)) {
    const { calls: count, inputTokens, cachedInputTokens, outputTokens, costUsd } = usageOf(calls);
    console.log(
      `${phase.padEnd(7)} ${count} calls, ${inputTokens} in (${cachedInputTokens} cached) / ${outputTokens} out tokens, $${costUsd.toFixed(4)}`,
    );
  }
  for (const [task, usage] of Object.entries(usageByTask(Object.values(modelCalls).flat()))) {
    console.log(
      `  ${task.padEnd(13)} ${usage.calls} calls, ${usage.inputTokens} in (${usage.cachedInputTokens} cached) / ${usage.outputTokens} out, $${usage.costUsd.toFixed(4)}`,
    );
  }
  if (runs.length > 0) {
    console.log(
      `ask cost per question: $${(usageOf(modelCalls.ask).costUsd / runs.length).toFixed(5)}`,
    );
  }
}

function printQuality({ traps, records }: MemoryQuality): void {
  if (traps.remembered.length > 0) {
    console.log(`remembered, but shouldn't be: ${traps.remembered.join(', ')}`);
  }
  if (records.wrong.length > 0) console.log(`not what was said: ${records.wrong.join(', ')}`);
  if (records.wrongPerson.length > 0) {
    console.log(`given to the wrong person: ${records.wrongPerson.join(', ')}`);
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
  console.log(`  first looked with: ${run.agent?.firstLookups.join(', ') || 'nothing'}`);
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
