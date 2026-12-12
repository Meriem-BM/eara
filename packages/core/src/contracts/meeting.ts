import type { RecordWithEmbedding } from '../ports/stores/scoped-queries.ts';
import type { CitationSource } from './ask.ts';

// What a live meeting keeps at hand: records loaded when the bot joins, through the
// room's scope, so answers and checks don't search during the call.

export interface MeetingRecord extends RecordWithEmbedding {
  source: CitationSource;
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
