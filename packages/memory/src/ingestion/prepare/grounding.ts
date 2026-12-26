import type { ExtractedRecord } from '@eara/core';
import { nameKey } from '@eara/core';
import { speechOf } from '../../common/sources.ts';
import { type EpisodeChunk, turnAt } from './chunks.ts';

// What the model says is checked here: the quote, who said it and who holds it.

const MIN_CONFIDENCE = 0.5;

export type DropReason =
  | 'quote_not_in_episode'
  | 'low_confidence'
  | 'unknown_speaker'
  | 'unknown_holder';

export interface CheckedRecord {
  extracted: ExtractedRecord;
  assertedBy: string;
  /** Null when the whole group agreed on it. */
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
  /** The person behind a name in the transcript, if we know them. */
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

  const claimed = context.personIdFor(record.speaker);
  if (claimed === undefined) return 'unknown_speaker';

  // It has to be in this episode, not in the one the model read as context.
  const charStart = findQuote(record.quote, claimed, context);
  if (charStart === -1) return 'quote_not_in_episode';
  const speaker = turnAt(context.chunk, charStart)?.speaker;
  const assertedBy = (speaker && context.personIdFor(speaker)) ?? claimed;

  let heldBy: string | null = null;
  if (nameKey(record.heldBy) !== 'group') {
    const holder = context.personIdFor(record.heldBy);
    // A guess would change what the record means.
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

/**
 * Finds where the speaker said it. When only someone else did, finds that instead, because the
 * model can name the wrong speaker.
 */
function findQuote(quote: string, speaker: string, context: ExtractionContext): number {
  const { content, turns } = context.chunk;
  for (const turn of turns) {
    if (context.personIdFor(turn.speaker) !== speaker) continue;
    const { start, end } = speechOf(turn);
    const index = content.slice(start, end).indexOf(quote);
    if (index !== -1) return start + index;
  }
  return content.indexOf(quote);
}

/** When the quote was said. */
function quoteTime(context: ExtractionContext, charIndex: number): Date {
  const offsetMs = turnAt(context.chunk, charIndex)?.startMs ?? context.chunk.startMs;
  return new Date(context.batchStart.getTime() + offsetMs);
}
