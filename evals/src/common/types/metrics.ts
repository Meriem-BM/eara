/** One row of a report. */
export interface Metric {
  name: string;
  value: number | null;
  target: string;
  /** Null when it is only reported. */
  passed: boolean | null;
  /** Where a share really lies, given how few items it was measured on. */
  range?: readonly [number, number];
}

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
}
