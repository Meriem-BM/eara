import type { CallLog } from '@eara/prompts';

/** What a run may cost. It stops before the next question or conversation, so it can go slightly over. */
export interface Budget {
  readonly limitUsd: number;
  add(call: CallLog): void;
  /** Every model call of the run. */
  calls(): readonly CallLog[];
  spentUsd(): number;
  /** Throws once the limit is reached, or when a call's cost can't be known. */
  check(): void;
}
