import type { ExtractedRecord } from '@eara/core';
import { nameKey } from '../people/participants.ts';
import { type EpisodeChunk, turnAt } from './chunks.ts';

// Model output is never trusted for what code can verify.

const MIN_CONFIDENCE = 0.5;

export type DropReason =
  | 'quote_not_in_episode'
  | 'low_confidence'
  | 'unknown_speaker'
  | 'unknown_holder';

export interface CheckedRecord {
  extracted: ExtractedRecord;
  assertedBy: string;
  /** null = the group's agreed position. */
  heldBy: string | null;
  charStart: number;
  charEnd: number;
  validFrom: Date;
}

export interface ExtractionCheck {
  accepted: CheckedRecord[];
  dropped: Record<DropReason, number>;
}

export interface ExtractionContext {
  chunk: EpisodeChunk;
  batchStart: Date;
  /** Person id for a name as written in the transcript; undefined if unknown. */
  personIdFor: (name: string) => string | undefined;
}

export function checkExtraction(
  records: readonly ExtractedRecord[],
  context: ExtractionContext,
): ExtractionCheck {
  const dropped: Record<DropReason, number> = {
    quote_not_in_episode: 0,
    low_confidence: 0,
    unknown_speaker: 0,
    unknown_holder: 0,
  };
  const accepted: CheckedRecord[] = [];

  for (const record of records) {
    const outcome = checkRecord(record, context);
    if (typeof outcome === 'string') dropped[outcome] += 1;
    else accepted.push(outcome);
  }
  return { accepted, dropped };
}

function checkRecord(
  record: ExtractedRecord,
  context: ExtractionContext,
): CheckedRecord | DropReason {
  if (record.confidence < MIN_CONFIDENCE) return 'low_confidence';

  // Exact substring of THIS episode, not the previous one given as context.
  const charStart = context.chunk.content.indexOf(record.quote);
  if (charStart === -1) return 'quote_not_in_episode';

  const assertedBy = context.personIdFor(record.speaker);
  if (assertedBy === undefined) return 'unknown_speaker';

  let heldBy: string | null = null;
  if (nameKey(record.heldBy) !== 'group') {
    const holder = context.personIdFor(record.heldBy);
    // Guessing the group (or the speaker) would change what the record means; drop it instead.
    if (holder === undefined) return 'unknown_holder';
    heldBy = holder;
  }

  return {
    extracted: record,
    assertedBy,
    heldBy,
    charStart,
    charEnd: charStart + record.quote.length,
    validFrom:
      record.validFrom === undefined ? quoteTime(context, charStart) : new Date(record.validFrom),
  };
}

/** When the quote was said: meeting start + the start of the turn containing it. */
function quoteTime(context: ExtractionContext, charIndex: number): Date {
  const offsetMs = turnAt(context.chunk, charIndex)?.startMs ?? context.chunk.startMs;
  return new Date(context.batchStart.getTime() + offsetMs);
}
