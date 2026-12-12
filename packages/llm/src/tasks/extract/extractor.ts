import type { ConversationLine, ExtractionInput, Extractor } from '@eara/core';
import type { LanguageModel } from 'ai';
import { callStructured } from '../../runtime/structured-call.ts';
import type { Telemetry } from '../../runtime/telemetry.ts';
import { taskVersion } from '../../runtime/version.ts';
import { ExtractWire, toExtractionOutput } from './schema.ts';

export interface ExtractorOptions {
  model: LanguageModel;
  modelRef: string;
  prompt: string;
  promptVersion: number;
  timeoutMs: number;
  telemetry: Telemetry;
}

export function createExtractor(options: ExtractorOptions): Extractor {
  return {
    version: taskVersion('extract', options.promptVersion, options.prompt, options.modelRef),
    extract: async (input) => {
      const wire = await callStructured({
        task: 'extract',
        model: options.model,
        modelRef: options.modelRef,
        system: options.prompt,
        userMessage: extractionMessage(input),
        schema: ExtractWire,
        timeoutMs: options.timeoutMs,
        telemetry: options.telemetry,
      });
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
  const previous = input.previousEpisode.map(renderLine).join('\n');
  return [
    `Channel: ${input.channel}`,
    `Title: ${input.title ?? '(none)'}`,
    `Participants: ${input.participants.join(', ')}`,
    '',
    '<previous_episode>',
    previous === '' ? '(none: this is the start)' : previous,
    '</previous_episode>',
    '',
    '<episode>',
    input.episode.map(renderLine).join('\n'),
    '</episode>',
  ].join('\n');
}

/** `[2026-11-12 13:04] Sara Lindqvist: text`, in UTC to the minute. */
const renderLine = (line: ConversationLine) =>
  `[${line.at.toISOString().slice(0, 16).replace('T', ' ')}] ${line.speaker}: ${line.text}`;
