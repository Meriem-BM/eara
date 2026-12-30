import { sameWords } from '../common/text.ts';
import { isSmallTalk } from '../hearing/lines.ts';
import type { Search, SearchResult } from '../types/answer.ts';

/**
 * Looks a question up. The search starts before the person has surely finished, and is reused when
 * the final question turns out the same.
 */
export function createSearch<Found extends SearchResult>(
  find: (question: string) => Promise<Found>,
) {
  let latest: Search<Found> | null = null;

  function search(question: string): Search<Found> {
    if (isSmallTalk(question)) return { question, found: null, done: Promise.resolve(null) };
    if (latest !== null && sameWords(latest.question, question)) return latest;

    const started: Search<Found> = { question, found: undefined, done: find(question) };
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
