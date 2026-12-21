import type { ConversationLine, ExtractionInput, Extractor } from '@eara/core';
import { asData } from '@eara/guard';
import { promptOf, type TaskOptions } from '../../runtime/task.ts';
import { ExtractWire, toExtractionOutput } from './schema.ts';

export function createExtractor(options: TaskOptions): Extractor {
  const prompt = promptOf('extract', options, ExtractWire);
  return {
    version: prompt.version,
    extract: async (input) => {
      const wire = await prompt.run(extractionMessage(input));
      return toExtractionOutput(wire);
    },
  };
}

/**
 * Source text goes here, inside tags the prompt describes, never in the system prompt.
 * Every line carries its own time: a chat or an email thread spans days, so relative
 * dates are resolved from the line, not from the start of the thread.
 */
function extractionMessage(input: ExtractionInput): string {
  return [
    `Channel: ${input.channel}`,
    `Title: ${input.title ?? '(none)'}`,
    `Participants: ${input.participants.join(', ')}`,
    '',
    asData('previous_episode', input.previousEpisode.map(renderLine)),
    '',
    asData('episode', input.episode.map(renderLine)),
  ].join('\n');
}

/** `[2026-11-12 13:04] Sara Lindqvist: text`, in UTC to the minute. */
const renderLine = (line: ConversationLine) =>
  `[${line.at.toISOString().slice(0, 16).replace('T', ' ')}] ${line.speaker}: ${line.text}`;
