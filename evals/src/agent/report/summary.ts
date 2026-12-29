import { summarizeRepeats } from '../../common/scoring/repeated-runs.ts';
import type { ItemRuns, RepeatSummary } from '../../common/types/metrics.ts';
import { share } from '../../common/utils/numbers.ts';
import { loopCountsOf } from '../run/totals.ts';
import type { CaseOutcome } from '../types/grade.ts';
import type { GradedRun } from '../types/report.ts';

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

/** A case passes on most of its runs, or on all of them where its category or company says so. */
export function summaryOf(runs: readonly GradedRun[]): RepeatSummary {
  const strict = new Set(runs.filter((run) => run.everyRun).map((run) => run.id));
  return summarizeRepeats(runs, (id) => strict.has(id));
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

const passRate = (items: readonly ItemRuns[]) => share(items.map(({ pass }) => pass)) ?? 0;
