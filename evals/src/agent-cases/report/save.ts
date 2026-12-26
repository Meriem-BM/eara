import { resultsPrefix } from '../../scoring/baseline.ts';
import type { Metric } from '../../scoring/metrics.ts';
import { stampNow, writeResults } from '../../scoring/results-file.ts';
import type { CaseResult } from '../run/result.ts';
import { totalsOf } from '../run/totals.ts';
import type { CaseOutcome } from '../suite.ts';

const FINISHES = new Set(['answer', 'reply', 'introduce', 'no_reply', 'clarify']);

/** Saves a run in results/, with everything needed to see why a case failed. */
export const saveOutcomes = (
  company: string,
  outcomes: readonly CaseOutcome[],
  metrics: readonly Metric[],
  versions: Record<string, string>,
): string =>
  writeResults(`${resultsPrefix('agentic', company)}${stampNow()}`, {
    versions,
    metrics,
    cases: outcomes.map(savedCase),
  });

const savedCase = ({ item, repeat, result, grade }: CaseOutcome) => ({
  id: item.id,
  repeat,
  category: item.category,
  place: item.place.id,
  askedBy: item.askedBy,
  message: item.message,
  ...savedReply(result),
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
    askedBy: item.followUps[index]?.askedBy,
    message: item.followUps[index]?.message,
    ...savedReply(turn),
  })),
  judged: {
    plan: grade.plan,
    task: grade.task,
    channel: grade.channel,
    question: grade.question,
  },
});

const savedReply = ({ sent, finish, trace }: CaseResult) => ({
  sent,
  finish,
  runId: trace?.runId ?? null,
});
