import type { RecordWithEmbedding } from '../../../domain/memory/records.ts';

// What a meeting is likely to touch, loaded ahead of time, and the meetings that are over.

/** What a meeting is likely to touch: its series, its people's open commitments, its topics. */
export interface MeetingRecordsQuery {
  seriesKey: string | null;
  /** Open commitments held by these people. */
  holderIds: readonly string[];
  /** Entities with one of these names, case-insensitive. */
  entityNames: readonly string[];
  limit: number;
}

/** A meeting that is over, and everyone who spoke in it. */
export interface PastMeeting {
  threadId: string;
  title: string;
  startedAt: Date;
  speakers: { name: string; personId: string | null }[];
}

export interface MeetingReading {
  /** Current records a meeting is likely to touch, newest first, with embeddings. */
  loadMeetingRecords(query: MeetingRecordsQuery): Promise<RecordWithEmbedding[]>;

  /** Visible meetings whose words are still kept, newest first. */
  listPastMeetings(limit: number): Promise<PastMeeting[]>;
}
