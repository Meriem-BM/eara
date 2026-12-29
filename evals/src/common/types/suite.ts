/** One thing a run got right or wrong, and why. */
export interface Check {
  name: string;
  pass: boolean;
  reason: string;
}

export interface Graded {
  pass: boolean;
  checks: readonly Check[];
  /** Shown as scores too, but never part of `pass` (budgets). */
  reported?: readonly Check[];
}

export interface Outcome<Item, Result, Grade extends Graded> {
  item: Item;
  /** 0 for the first run of an item, 1 for its second, ... */
  repeat: number;
  result: Result;
  grade: Grade;
}

export interface SuiteSpec<Item extends { id: string }, Result, Grade extends Graded> {
  /** Shown in Promptfoo's viewer, which keeps each run under it. */
  description: string;
  providerId: string;
  items: readonly Item[];
  /** What the viewer shows as the prompt. */
  message(item: Item): string;
  label(item: Item): string;
  /** Asks one item: what the asker would have received, and everything grading needs. */
  run(
    item: Item,
  ): Promise<{ result: Result; output: string; latencyMs: number; costUsd: number | null }>;
  grade(item: Item, result: Result): Promise<Grade>;
  /** Called after each graded run, for progress output. */
  onOutcome?(outcome: Outcome<Item, Result, Grade>): void;
}
