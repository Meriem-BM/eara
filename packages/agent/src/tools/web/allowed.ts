import { repeatsVerbatim } from '@eara/guard';
import type { CitableItem } from '../types/citable.ts';

// What may leave Eara in a web lookup. Code decides this, so a hidden order can't.

/** A search may not repeat this many characters in a row from something private. */
const MAX_PRIVATE_QUOTE = 30;

/** Finds links, also those written without https. */
const LINK = /(?:https?:\/\/)?(?:[\p{L}\p{N}-]+\.)+\p{L}{2,}(?::\d+)?(?:[/?#][^\s<>|"']*)?/giu;

/**
 * True when the search repeats something this run read from memory, a calendar or a tool. The
 * asker's own words are theirs to search for.
 */
export function repeatsPrivate(
  query: string,
  found: readonly CitableItem[],
  words: readonly string[],
): boolean {
  const asked = query.toLowerCase();
  if (words.some((said) => said.toLowerCase().includes(asked))) return false;
  return found.some(
    ({ type, text }) => type !== 'web' && repeatsVerbatim(query, text, MAX_PRIVATE_QUOTE),
  );
}

/**
 * The link as the asker wrote it or a search returned it, or null when it is neither. A link the
 * model made up could carry something private out, so we only ever open one we already had.
 */
export function knownLink(
  url: string,
  found: readonly CitableItem[],
  words: readonly string[],
): string | null {
  const returned = found.filter(({ type }) => type === 'web').map(({ id }) => id);
  const written = words.flatMap((said) => said.match(LINK) ?? []).map(fullLink);
  const wanted = comparable(fullLink(url));
  return [...returned, ...written].find((known) => comparable(known) === wanted) ?? null;
}

/** With its scheme, and without the punctuation of the sentence around it. */
function fullLink(written: string): string {
  const link = written.replace(/[.,;:!?)\]}*]+$/, '');
  return /^https?:\/\//i.test(link) ? link : `https://${link}`;
}

/** People and models write the same link with or without www, a last slash or https. */
function comparable(link: string): string {
  if (!URL.canParse(link)) return link;
  const { host, pathname, search } = new URL(link);
  return `${host.replace(/^www\./, '')}${pathname.replace(/\/$/, '')}${search}`;
}
