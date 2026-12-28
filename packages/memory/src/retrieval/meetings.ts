import type {
  MeetingContext,
  MeetingContextInput,
  MeetingRecap,
  MeetingRecord,
  Scope,
} from '@eara/core';
import { citedSource, describeSource, threadsOf } from '../common/sources.ts';
import type { ReadDeps } from '../deps.ts';
import { toView } from './records.ts';

/** Enough for a meeting, and few enough to search in memory on every question. */
const MEETING_RECORD_LIMIT = 300;

/** The most words a project's name has, when it is looked for in a title. */
const LONGEST_NAME = 5;

/** Reads what a meeting is likely to be about. With a room scope, only what everyone there can see. */
export function meetingContext(
  deps: Pick<ReadDeps, 'scopedStore'>,
  scope: Scope,
  input: MeetingContextInput,
): Promise<MeetingContext> {
  return deps.scopedStore.withScope(scope, async (tx) => {
    const loaded = await tx.loadMeetingRecords({
      seriesKey: input.seriesKey,
      holderIds: input.holderIds,
      entityNames: possibleNamesIn(input.title),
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
    return { records };
  });
}

/** Reads what came out of a meeting. Someone who can't see the meeting gets an empty recap. */
export function meetingRecap(
  deps: Pick<ReadDeps, 'scopedStore'>,
  scope: Scope,
  threadId: string,
): Promise<MeetingRecap> {
  return deps.scopedStore.withScope(scope, async (tx) => {
    const records = await tx.listRecords({
      kind: null,
      entityName: null,
      includeHistory: false,
      threadId,
      limit: MEETING_RECORD_LIMIT,
    });
    const recordIds = records.map(({ id }) => id);
    const edges = await tx.listEdges({ recordIds, kinds: ['supersedes'], asOf: null });
    const replaced = await tx.getRecords([...new Set(edges.map(({ toId }) => toId))], null);

    const changes = records.flatMap((after) => {
      const edge = edges.find(({ fromId }) => fromId === after.id);
      const before = replaced.find(({ id }) => id === edge?.toId);
      return before ? [{ before: toView(before, false), after: toView(after, true) }] : [];
    });
    const changed = new Set(changes.map(({ after }) => after.id));
    const others = records.filter(({ id }) => !changed.has(id)).map((each) => toView(each, true));
    return {
      decisions: others.filter(({ kind }) => kind === 'decision'),
      promises: others.filter(({ commitmentState }) => commitmentState === 'open'),
      changes,
    };
  });
}

/**
 * Every name a title could hold: each word and each group of words, also without the
 * punctuation around it. The whole title too, for languages written without spaces.
 */
function possibleNamesIn(title: string): string[] {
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
