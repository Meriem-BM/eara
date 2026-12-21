import type { ChannelKind, ConversationInput, TranscriptInput } from '@eara/core';
import { nameKey } from '@eara/core';
import { redactSecrets } from '@eara/guard';
import { collectParticipants, distinctPeople, type Participant } from './people/participants.ts';
import type { Turn } from './prepare/chunks.ts';

/** What one ingest adds to a thread, whatever the channel. */
export interface Batch {
  channel: ChannelKind;
  externalId: string;
  title: string | null;
  seriesKey: string | null;
  /** When the batch starts; every turn is timed in ms from here. */
  base: Date;
  turns: Turn[];
  /** Everyone to resolve to a person: the audience and every sender. */
  participants: Participant[];
  /** Name keys of who can see it; a meeting is seen by everyone who took part. */
  audience: 'everyone' | string[];
  /** Everyone who could see the thread before sees this batch too. */
  keepEarlierAudience: boolean;
  /**
   * When it was received, if an earlier try failed. What was written since, and who
   * joined since, must not touch it.
   */
  lateFrom: Date | null;
  /** Every member of the workspace sees it too: company knowledge. */
  sharedWithCompany: boolean;
  /**
   * A meeting arrives whole: seeing it again changes nothing. A chat or an email
   * thread arrives in parts, each added to the thread, and the member it came in
   * through always sees it.
   */
  arrives: 'whole' | 'in-parts';
}

export function transcriptBatch(transcript: TranscriptInput): Batch {
  return {
    channel: 'meeting',
    externalId: transcript.externalId,
    title: transcript.title,
    seriesKey: transcript.seriesKey ?? null,
    base: new Date(transcript.startedAt),
    turns: transcript.turns,
    participants: collectParticipants(transcript),
    audience: 'everyone',
    keepEarlierAudience: false,
    lateFrom: null,
    sharedWithCompany: false,
    arrives: 'whole',
  };
}

/**
 * Messages in time order, timed from the earliest (a forwarded message can be older
 * than the one it came with). Senders are resolved but only the listed audience
 * can see the result.
 */
export function conversationBatch(input: ConversationInput, lateFrom: Date | null = null): Batch {
  const people = distinctPeople([...input.audience, ...input.messages.map((m) => m.sender)]);
  const messages = input.messages
    .map((message) => ({ message, at: new Date(message.at).getTime() }))
    .toSorted((a, b) => a.at - b.at);
  const baseMs = messages[0]?.at ?? 0;
  return {
    channel: input.channel,
    externalId: input.externalId,
    title: input.title,
    seriesKey: null,
    base: new Date(baseMs),
    turns: messages.map(({ message, at }) => ({
      speaker: people.nameOf(message.sender),
      startMs: at - baseMs,
      endMs: at - baseMs,
      text: message.text,
      messageId: message.externalId,
    })),
    participants: people.participants,
    audience: [...new Set(input.audience.map((who) => nameKey(people.nameOf(who))))],
    keepEarlierAudience: input.keepEarlierAudience === true,
    lateFrom,
    sharedWithCompany: input.sharedWithCompany === true,
    arrives: 'in-parts',
  };
}

/**
 * The batch with every secret taken out of its words and title, before anything reads
 * it: no episode, record, quote or embedding ever holds one. How many were removed.
 */
export function withoutSecrets(batch: Batch): { batch: Batch; redacted: number } {
  let redacted = 0;
  const clean = (text: string) => {
    const result = redactSecrets(text);
    redacted += result.kinds.length;
    return result.text;
  };
  const turns = batch.turns.map((turn) => ({ ...turn, text: clean(turn.text) }));
  const title = batch.title === null ? null : clean(batch.title);
  return { batch: { ...batch, turns, title }, redacted };
}
