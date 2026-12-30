import type { CallLine } from '../../../contracts/meeting.ts';

// After a meeting, one model writes each person who was there an email about it.

export interface RecapInput {
  /** Only what the reader may see of it. */
  call: {
    title: string;
    startedAt: Date;
    people: readonly string[];
    lines: readonly CallLine[];
  };
  /** What memory kept, a sentence each. */
  noted: { decided: readonly string[]; promised: readonly string[] };
  reader: string;
  /** What was wrong with the one just written. */
  problems: readonly string[];
}

export interface WrittenRecap {
  /** The news in a few words. */
  subject: string;
  opening: string;
  /** What the reader promised, a sentence each. */
  yours: readonly string[];
  /** What others promised. */
  others: string | null;
  /** What was raised and not settled. */
  open: string | null;
}

export interface RecapWriter {
  readonly version: string;
  write(input: RecapInput): Promise<WrittenRecap>;
}
