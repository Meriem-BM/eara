import type { RecordWithEmbedding } from '../../../domain/memory/records.ts';

// What a meeting is likely to touch, loaded ahead of time.

/** What a meeting is likely to touch: its series, its people's open commitments, its topics. */
export interface MeetingRecordsQuery {
  seriesKey: string | null;
  /** Open commitments held by these people. */
  holderIds: readonly string[];
  /** Entities with one of these names (canonical or alias), case-insensitive. */
  entityNames: readonly string[];
  limit: number;
}

export interface MeetingReading {
  /** Current records a meeting is likely to touch, newest (valid_from) first, with embeddings. */
  loadMeetingRecords(query: MeetingRecordsQuery): Promise<RecordWithEmbedding[]>;
}
