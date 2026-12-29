import type { ExtractedRecord } from '@eara/core';
import type { EpisodeChunk } from './chunks.ts';

export type DropReason =
  'quote_not_in_episode' | 'low_confidence' | 'unknown_speaker' | 'unknown_holder';

export interface CheckedRecord {
  extracted: ExtractedRecord;
  assertedBy: string;
  /** Null when the whole group agreed on it. */
  heldBy: string | null;
  charStart: number;
  charEnd: number;
  /** When it was said. A date it starts on is in its words. */
  saidAt: Date;
}

export interface ExtractionCheck {
  accepted: CheckedRecord[];
  dropped: Record<DropReason, number>;
}

export interface ExtractionContext {
  chunk: EpisodeChunk;
  batchStart: Date;
  /** The person behind a name in the transcript, if we know them. */
  knownKeyOf: (name: string) => string | undefined;
}
