import type { CitationSource } from '@eara/core';
import { sameWords } from '../../common/text.ts';
import { isSmallTalk } from '../hearing/small-talk.ts';

export interface Found {
  text: string;
  source: CitationSource | null;
  /** Why memory wasn't used: a guest is here, or we can't tell who is. */
  memoryOff?: 'guest' | 'unsure';
}

export interface Search {
  question: string;
  found: Found | null;
  done: Promise<Found>;
}

const NOTHING: Found = { text: '', source: null };

/**
 * Looks a question up in memory. The search starts before the person has surely
 * finished, and is reused when the final question turns out the same.
 */
export function createSearch(find: (question: string) => Promise<Found>) {
  let latest: Search | null = null;

  function search(question: string): Search {
    if (isSmallTalk(question)) return { question, found: NOTHING, done: Promise.resolve(NOTHING) };
    if (latest !== null && sameWords(latest.question, question)) return latest;

    const started: Search = { question, found: null, done: find(question) };
    latest = started;
    started.done.then(
      (found) => {
        started.found = found;
      },
      () => {
        if (latest === started) latest = null;
      },
    );
    return started;
  }

  return {
    search,
    forget: () => {
      latest = null;
    },
  };
}
