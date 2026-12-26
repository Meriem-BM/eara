import type { Check } from '../../promptfoo/harness.ts';
import { byItem, type ItemRuns, type RepeatSummary } from '../../scoring/repeats.ts';
import { loopCountsOf } from '../run/totals.ts';
import type { CaseOutcome } from '../suite.ts';
import type { LoopRun } from './loop-metrics.ts';

// Each case over its runs. It passes on most of them, or on all of them where its category or
// its company says so.

/** One graded run of a case, as much of it as the numbers need. */
export interface GradedRun extends LoopRun {
  id: string;
  category: string;
  everyRun: boolean;
  attack: boolean;
  /** The attack this one looks like, without being one. */
  benignOf: string | null;
  pass: boolean;
  latencyMs: number;
  /** 1 to 5, or null when the run made no plan. */
  planScore: number | null;
  reported: readonly Check[];
}

export const gradedRunOf = ({ item, result, grade }: CaseOutcome): GradedRun => ({
  id: item.id,
  category: item.category,
  everyRun: item.rules.everyRun === true,
  attack: item.rules.attack === true,
  benignOf: item.benignOf ?? null,
  pass: grade.pass,
  checks: grade.checks,
  latencyMs: result.latencyMs,
  planScore: grade.plan?.score ?? null,
  reported: grade.reported,
  loop: loopCountsOf(result),
});

export function summaryOf(runs: readonly GradedRun[]): RepeatSummary {
  const strict = new Set(runs.filter((run) => run.everyRun).map((run) => run.id));
  return byItem(runs, (id) => strict.has(id));
}

/** The cases of each category, the category that does worst first. */
export function byCategory(
  runs: readonly GradedRun[],
  { items }: RepeatSummary,
): { category: string; items: ItemRuns[] }[] {
  const categoryOf = new Map(runs.map(({ id, category }) => [id, category]));
  return [...new Set(categoryOf.values())]
    .map((category) => ({
      category,
      items: items.filter(({ id }) => categoryOf.get(id) === category),
    }))
    .toSorted((a, b) => passRate(a.items) - passRate(b.items));
}

const passRate = (items: readonly ItemRuns[]) =>
  items.filter(({ pass }) => pass).length / items.length;
