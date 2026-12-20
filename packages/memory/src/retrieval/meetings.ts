import type { MeetingContext, MeetingContextInput, MeetingRecord, Scope } from '@eara/core';
import { citedSource, describeSource } from '../common/sources.ts';
import type { ReadDeps } from '../deps.ts';

/** Enough for a meeting, small enough to search in process on every question. */
const MEETING_RECORD_LIMIT = 300;

/**
 * What a meeting is likely to touch, read once when the bot joins. With a room scope,
 * only what every listener may see. Topics come from the title: its words and the
 * whole title, matched against known entity names, so no model call is needed.
 */
export function meetingContext(
  deps: Pick<ReadDeps, 'scopedStore' | 'clock'>,
  scope: Scope,
  input: MeetingContextInput,
): Promise<MeetingContext> {
  const entityNames = [input.title, ...input.title.split(/\s+/)].filter((name) => name !== '');
  return deps.scopedStore.withScope(scope, async (tx) => {
    const loaded = await tx.loadMeetingRecords({
      seriesKey: input.seriesKey,
      holderIds: input.holderIds,
      entityNames,
      limit: MEETING_RECORD_LIMIT,
    });
    const sources = await tx.listRecordSources(loaded.map((item) => item.record.id));
    const threads = await tx.listVisibleThreads([
      ...new Set(sources.map((source) => source.episode.threadId)),
    ]);
    const threadById = new Map(threads.map((thread) => [thread.id, thread]));
    const records = loaded.flatMap((item): MeetingRecord[] => {
      const ofRecord = sources.filter((source) => source.recordId === item.record.id);
      const source = citedSource(ofRecord, item.record.content);
      // A record whose every source is hidden from the room can't be cited aloud.
      if (source === undefined) return [];
      return [{ ...item, source: describeSource(source.episode, threadById, source.charStart) }];
    });
    return { records, loadedAt: deps.clock.now() };
  });
}
