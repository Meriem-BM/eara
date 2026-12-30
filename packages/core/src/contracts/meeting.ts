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
}

export interface MeetingContextInput {
  seriesKey: string | null;
  title: string;
  /** Everyone in the room: their open commitments are loaded. */
  holderIds: readonly string[];
}

// A finished meeting with someone from outside, read again to follow up on it.

export interface CallLine {
  speaker: string;
  text: string;
}

/** Only people who spoke are named. Someone who may be a teammate is never a guest. */
export interface GuestCall {
  threadId: string;
  title: string;
  startedAt: Date;
  guests: string[];
  team: string[];
  askerSpoke: boolean;
}

export interface CallTranscript {
  lines: CallLine[];
  /** The episodes it was read from. */
  episodeIds: string[];
}
