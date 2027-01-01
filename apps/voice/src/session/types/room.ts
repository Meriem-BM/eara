import type { CitationSource, PersonHere } from '@eara/core';

/** What memory has for a question, for everyone in the room. */
export interface Found {
  text: string;
  source: CitationSource | null;
  /** Why memory wasn't used: a guest is here, nobody confirmed who is, or we can't tell. */
  memoryOff?: 'guest' | 'unconfirmed' | 'unsure';
}

export interface Participant {
  id: string;
  name: string;
  email: string | null;
}

/** Asks whoever brought Eara, in private, if these people are who they say. True only on a yes. */
export type ConfirmPeople = (
  people: readonly PersonHere[],
  signal: AbortSignal,
) => Promise<boolean>;
