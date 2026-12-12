import type { RetrievedItem } from '../ports/models/answerer.ts';
import type { CitationSource } from './ask.ts';

/**
 * What memory found for a question, before any answer is written: the same items ask
 * shows its answerer, read in the asker's scope. Live voice answers from these itself.
 */
export interface Findings {
  items: RetrievedItem[];
  /** Where the best match was said; null when nothing was found. */
  source: CitationSource | null;
}
