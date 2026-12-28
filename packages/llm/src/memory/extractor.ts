import {
  type ConversationLine,
  EntityKind,
  ExtractedRecord,
  type ExtractionInput,
  type ExtractionOutput,
  type Extractor,
  RecordKind,
} from '@eara/core';
import { asData, asJson } from '@eara/guard';
import { z } from 'zod';
import { defineTask, promptOf } from '../setup/task.ts';

// Providers need every field present, so "not given" is null. Ranges and dates are checked after.
const ExtractWire = z.object({
  records: z.array(
    z.object({
      kind: RecordKind,
      content: z.string(),
      quote: z.string(),
      speaker: z.string(),
      heldBy: z.string(),
      entities: z.array(z.object({ name: z.string(), kind: EntityKind })),
      dueDate: z.string().nullable(),
      confidence: z.number(),
    }),
  ),
});

/** Finds what is worth remembering in a conversation. */
export const extractor = defineTask({ name: 'extract' }, (task): Extractor => {
  const prompt = promptOf(task, ExtractWire);

  return {
    version: prompt.version,
    extract: async (input) => toExtractionOutput(await prompt.run(extractionMessage(input))),
  };
});

/**
 * Drops a record with an empty quote, and keeps the rest of the meeting. A due date we can't read
 * is left out, because the promise still counts without it.
 */
function toExtractionOutput(wire: z.infer<typeof ExtractWire>): ExtractionOutput {
  const records = wire.records.flatMap(({ dueDate, ...record }) => {
    const due = z.iso.date().safeParse(dueDate);
    const parsed = ExtractedRecord.safeParse({
      ...record,
      ...(due.success ? { dueDate: due.data } : {}),
    });
    return parsed.success ? [parsed.data] : [];
  });
  return { records };
}

const extractionMessage = (input: ExtractionInput) =>
  [
    `Channel: ${input.channel}`,
    `Title: ${input.title === null ? '(none)' : asJson(input.title)}`,
    `Participants: ${asJson(input.participants)}`,
    '',
    asData('previous_episode', input.previousEpisode.map(renderLine)),
    '',
    asData('episode', input.episode.map(renderLine)),
  ].join('\n');

/**
 * `[2026-11-12 13:04] Sara Lindqvist: text`, in UTC. Each line has its own time, because a chat
 * can last days and "tomorrow" depends on when it was said.
 */
const renderLine = (line: ConversationLine) =>
  `[${line.at.toISOString().slice(0, 16).replace('T', ' ')}] ${line.speaker}: ${line.text}`;
