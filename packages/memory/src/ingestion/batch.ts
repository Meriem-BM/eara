import type { ChannelKind, ConversationInput, TranscriptInput } from '@eara/core';
import { nameKey } from '@eara/core';
import { cleanInput } from '@eara/guard';
import { collectParticipants, distinctPeople, type Participant } from './people/participants.ts';
import type { Turn } from './prepare/chunks.ts';

/** What one ingest adds to a thread, whatever the channel. */
export interface Batch {
  channel: ChannelKind;
  externalId: string;
  title: string | null;
  seriesKey: string | null;
  /** When the batch starts. Turns are timed in ms from here. */
  base: Date;
  turns: Turn[];
  /** Everyone in it: who can see it, and who wrote. */
  participants: Participant[];
  /** Name keys of who can see it. For a meeting, everyone who took part. */
  audience: 'everyone' | string[];
  /** True when everyone who could see the thread before can see this too. */
  keepEarlierAudience: boolean;
  /**
   * When it was received, if an earlier try failed. People who joined since can't see it, and
   * newer memories aren't replaced by it.
   */
  lateFrom: Date | null;
  /** True for company knowledge, which every member can see. */
  sharedWithCompany: boolean;
  /**
   * A meeting arrives whole, so the same one again changes nothing. A chat or email thread
   * arrives in parts, and the member it came in through can always see it.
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
 * Puts messages in time order, because a forwarded one can be older than the one it came with.
 * Only the listed audience can see them, so a sender who isn't listed can't.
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
 * Takes secrets and hidden characters out of the words and the title, before anything reads or
 * saves them. Also says how many were removed.
 */
export function withoutSecrets(batch: Batch): { batch: Batch; redacted: number } {
  let redacted = 0;
  const clean = (text: string) => {
    const result = cleanInput(text);
    redacted += result.kinds.length;
    return result.text;
  };
  const turns = batch.turns.map((turn) => ({ ...turn, text: clean(turn.text) }));
  const title = batch.title === null ? null : clean(batch.title);
  return { batch: { ...batch, turns, title }, redacted };
}
