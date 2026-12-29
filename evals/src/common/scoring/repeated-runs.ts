import type { RepeatSummary } from '../types/metrics.ts';

/**
 * Each item over its runs. It passes when most of them do, or all of them for `everyRun`, and it is
 * steady when they all agree.
 */
export function summarizeRepeats(
  runs: ReadonlyArray<{ id: string; pass: boolean }>,
  everyRun: (id: string) => boolean = () => false,
): RepeatSummary {
  const counts = new Map<string, { runs: number; passes: number }>();
  for (const run of runs) {
    const count = counts.get(run.id) ?? { runs: 0, passes: 0 };
    count.runs += 1;
    if (run.pass) count.passes += 1;
    counts.set(run.id, count);
  }
  const items = [...counts].map(([id, { runs: total, passes }]) => ({
    id,
    runs: total,
    passes,
    pass: everyRun(id) ? passes === total : passes * 2 > total,
    steady: passes === 0 || passes === total,
  }));
  return {
    items,
    consistency: items.length === 0 ? 1 : items.filter((item) => item.steady).length / items.length,
  };
}
