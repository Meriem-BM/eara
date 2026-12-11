import type { ExtractionInput, Extractor } from '@eara/core';
import type { LanguageModel } from 'ai';
import { callStructured } from '../../runtime/structured-call.ts';
import type { Telemetry } from '../../runtime/telemetry.ts';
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
    version: `extract@v${options.promptVersion}/${options.modelRef}`,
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

/** Source text goes here, inside tags the prompt describes, never in the system prompt. */
function extractionMessage(input: ExtractionInput): string {
  return [
    `Meeting title: ${input.meetingTitle}`,
    `Meeting date: ${input.meetingDate.toISOString()}`,
    `Attendees: ${input.attendees.join(', ')}`,
    '',
    '<previous_episode>',
    input.previousEpisodeText ?? '(none: this is the start of the meeting)',
    '</previous_episode>',
    '',
    '<episode>',
    input.episodeText,
    '</episode>',
  ].join('\n');
}
