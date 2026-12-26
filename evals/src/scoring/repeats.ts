// Model output varies run to run, so a full run asks everything more than once. An item
// passes when most of its runs do, or every run where once is too often. It is steady when every run agrees, and flaky when
// they don't, which says more about it than any single result.

export interface ItemRuns {
  id: string;
  runs: number;
  passes: number;
  pass: boolean;
  steady: boolean;
}

export interface RepeatSummary {
  /** In the order items first appear. */
  items: ItemRuns[];
  /** Share of items whose runs all agree. */
  consistency: number;
  /** Items whose runs disagree. */
  flaky: string[];
}

/** `everyRun` names the items that pass only when every run does. */
export function byItem(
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
    flaky: items.filter((item) => !item.steady).map((item) => item.id),
  };
}
