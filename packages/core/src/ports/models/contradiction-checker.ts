import type { ConversationLine } from './extractor.ts';

// While a meeting runs: does what was just said work from a record that has changed?

export interface ContradictionCheckInput {
  lines: readonly ConversationLine[];
  records: readonly { id: string; content: string; validFrom: Date }[];
}

export interface Contradiction {
  /** One of the input records; checked in code. */
  recordId: string;
  /** Exact words from one of the lines; checked in code. */
  quote: string;
  confidence: number;
}

export interface ContradictionChecker {
  readonly version: string;
  check(input: ContradictionCheckInput): Promise<{ conflicts: Contradiction[] }>;
}
