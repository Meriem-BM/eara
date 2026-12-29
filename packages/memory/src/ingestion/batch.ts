import type { ConversationInput, TranscriptInput } from '@eara/core';
import { nameKey } from '@eara/core';
import { cleanInput } from '@eara/guard';
import { collectParticipants, distinctPeople } from './people/participants.ts';
import type { Batch } from './types/batch.ts';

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
