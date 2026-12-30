import type { CitationSource } from '@eara/core';

/** What memory has for a question, for everyone in the room. */
export interface Found {
  text: string;
  source: CitationSource | null;
  /** Why memory wasn't used: a guest is here, or we can't tell who is. */
  memoryOff?: 'guest' | 'unsure';
}

export interface Participant {
  id: string;
  name: string;
  email: string | null;
}
