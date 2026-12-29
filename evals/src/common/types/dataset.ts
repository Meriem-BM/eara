import type { TranscriptInput } from '@eara/core';
import type { EvalQuestion, Label } from '../schemas/dataset.ts';

/** What a company said, what should be remembered of it, and what we ask about it. */
export interface Dataset {
  /** In the order they happened, which is the order they are ingested. */
  meetings: TranscriptInput[];
  /** Hand-labelled records, by meeting external id. */
  labels: Map<string, Label[]>;
  questions: EvalQuestion[];
}
