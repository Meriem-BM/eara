import type { RecordWithEmbedding } from '../domain/memory/records.ts';
import type { CitationSource } from './ask.ts';

// What a live meeting keeps at hand: records loaded when the bot joins, through the
// room's scope, so answers and checks don't search during the call.

export interface MeetingRecord extends RecordWithEmbedding {
  /** Null when the conversation it came from has been erased. */
  source: CitationSource | null;
}

export interface MeetingContext {
  records: MeetingRecord[];
  loadedAt: Date;
}

export interface MeetingContextInput {
  seriesKey: string | null;
  title: string;
  /** Everyone in the room: their open commitments are loaded. */
  holderIds: readonly string[];
}
