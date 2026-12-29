import type { Episode, SourceLocation } from '@eara/core';
import { speechOf } from '../../common/sources.ts';

// Covers words in a conversation. They are covered and not cut out, so everything after them
// stays in the same place and other quotes still point to the right words.

/** Part of an episode's text. */
export interface Span {
  start: number;
  end: number;
}

/** The parts to cover in each episode, by its id. */
export type SpansByEpisode = ReadonlyMap<string, readonly Span[]>;

const COVER = '█';

export const mask = (content: string, spans: readonly Span[]): string =>
  spans.reduce(
    (text, { start, end }) =>
      text.slice(0, start) + COVER.repeat(Math.max(0, end - start)) + text.slice(end),
    content,
  );

/** Covers these words everywhere in a text, also where they overlap. */
export const maskWords = (text: string, words: readonly string[]): string =>
  mask(
    text,
    words.filter((said) => said !== '').flatMap((said) => placesOf(said, text)),
  );

function placesOf(said: string, text: string): Span[] {
  const places: Span[] = [];
  for (let start = text.indexOf(said); start !== -1; start = text.indexOf(said, start + 1)) {
    places.push({ start, end: start + said.length });
  }
  return places;
}

/** True when nothing anyone said is left. */
export const isEmptied = ({ meta }: Episode, masked: string): boolean =>
  (meta.turns ?? []).every((turn) => {
    const { start, end } = speechOf(turn);
    return masked.slice(start, end).replaceAll(COVER, '').trim() === '';
  });

/** Finds this person's messages that contain these words. Each one is taken whole. */
export const messagesWith = (
  episode: Episode,
  personIds: readonly string[],
  words: string,
): Span[] =>
  (episode.meta.turns ?? [])
    .filter(({ personId }) => personId !== null && personIds.includes(personId))
    .map(speechOf)
    .filter(({ start, end }) => episode.content.slice(start, end).includes(words));

export function groupByEpisode(
  found: readonly { episodeId: string; spans: readonly Span[] }[],
): SpansByEpisode {
  const grouped = new Map<string, readonly Span[]>();
  for (const { episodeId, spans } of found) {
    grouped.set(episodeId, [...(grouped.get(episodeId) ?? []), ...spans]);
  }
  return grouped;
}

/** Whether any of a source's words are in these parts. */
export function isCovered(covered: SpansByEpisode, source: SourceLocation): boolean {
  const span = spanOf(source);
  if (span === null) return false;
  const spans = covered.get(source.episodeId) ?? [];
  return spans.some(({ start, end }) => start < span.end && span.start < end);
}

/** Where a source's quote is, or null when it has none. */
export const spanOf = ({ charStart, charEnd }: SourceLocation): Span | null =>
  charStart === null || charEnd === null ? null : { start: charStart, end: charEnd };
