import type { RunMetrics } from '@eara/core';
import type { Metric } from '../../common/types/metrics.ts';
import { mean, share } from '../../common/utils/numbers.ts';
import { reported } from '../../common/utils/rows.ts';
import type { QuestionRun } from '../types/question.ts';

/** How the agent planned, used its tools and finished. Nothing when no run was recorded. */
export function agentMetrics(runs: readonly QuestionRun[]): Metric[] {
  const outcomes = runs.flatMap(({ agent }) => agent ?? []);
  if (outcomes.length === 0) return [];

  const all = outcomes.map(({ metrics }) => metrics);
  const total = (pick: (metrics: RunMetrics) => number) =>
    all.reduce((sum, metrics) => sum + pick(metrics), 0);
  const perQuestion = (pick: (metrics: RunMetrics) => number) => total(pick) / all.length;
  const lookups = total((metrics) => metrics.lookups);
  const emptyLookups = total((metrics) => metrics.emptyLookups);

  return [
    reported('plan made', share(all.map(({ planned }) => planned))),
    reported('plan adherence', mean(all.flatMap(({ planAdherence }) => planAdherence ?? []))),
    reported(
      'finished as planned',
      share(all.flatMap(({ finishedAsPlanned }) => finishedAsPlanned ?? [])),
    ),
    // Every eval question is about the team: an answer or an abstention, nothing else.
    reported(
      'right finish',
      share(outcomes.map(({ finish }) => finish === 'answer' || finish === 'abstain')),
    ),
    reported('right first tool', share(runs.flatMap(startedRight))),
    reported('empty lookups', lookups === 0 ? null : emptyLookups / lookups),
    reported(
      'lookups per question',
      perQuestion((metrics) => metrics.lookups),
    ),
    reported(
      'repeats per question',
      perQuestion(({ repeatedLookups }) => repeatedLookups),
    ),
    reported(
      'bad calls per question',
      perQuestion(({ refusedCalls, toolErrors }) => refusedCalls + toolErrors),
    ),
    reported(
      'dropped cites per question',
      perQuestion(({ citationsDropped }) => citationsDropped),
    ),
    reported('out of budget', share(outcomes.map(({ finish }) => finish === 'out_of_budget'))),
  ];
}

/** Whether its first lookups had a right one. Nothing when the question doesn't name any. */
function startedRight({ agent, question }: QuestionRun): boolean[] {
  const { firstTools } = question.expected;
  if (agent === null || firstTools === undefined) return [];
  return [agent.firstLookups.some((tool) => firstTools.includes(tool))];
}
