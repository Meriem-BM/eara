import type { MeetingContext, MeetingContextInput, MeetingRecord, Scope } from '@eara/core';
import { citedSource, describeSource, threadsOf } from '../common/sources.ts';
import type { ReadDeps } from '../deps.ts';

/** Enough for a meeting, and few enough to search in memory on every question. */
const MEETING_RECORD_LIMIT = 300;

/** The most words a project's name has, when it is looked for in a title. */
const LONGEST_NAME = 5;

/** Reads what a meeting is likely to be about. With a room scope, only what everyone there can see. */
export function meetingContext(
  deps: Pick<ReadDeps, 'scopedStore' | 'clock'>,
  scope: Scope,
  input: MeetingContextInput,
): Promise<MeetingContext> {
  return deps.scopedStore.withScope(scope, async (tx) => {
    const loaded = await tx.loadMeetingRecords({
      seriesKey: input.seriesKey,
      holderIds: input.holderIds,
      entityNames: namesIn(input.title),
      limit: MEETING_RECORD_LIMIT,
    });
    const sources = await tx.listRecordSources(loaded.map((item) => item.record.id));
    const threads = await threadsOf(
      tx,
      sources.map(({ episode }) => episode),
    );

    const records = loaded.map((item): MeetingRecord => {
      const own = sources.filter(({ recordId }) => recordId === item.record.id);
      const source = citedSource(own, item.record.content);
      return {
        ...item,
        source: source ? describeSource(source.episode, threads, source.charStart) : null,
      };
    });
    return { records, loadedAt: deps.clock.now() };
  });
}

/**
 * Every name a title could hold: each word and each group of words, also without the
 * punctuation around it. The whole title too, for languages written without spaces.
 */
function namesIn(title: string): string[] {
  const words = title.split(/\s+/).filter((word) => word !== '');
  const names = new Set([title.trim()]);
  for (let start = 0; start < words.length; start += 1) {
    for (let end = start + 1; end <= Math.min(words.length, start + LONGEST_NAME); end += 1) {
      const name = words.slice(start, end).join(' ');
      names.add(name).add(name.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''));
    }
  }
  names.delete('');
  return [...names];
}
