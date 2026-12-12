import type { VoiceAnswerer, VoiceAnswerInput } from '@eara/core';
import { type LanguageModel, streamText } from 'ai';
import { recordCall, type Telemetry } from '../../runtime/telemetry.ts';
import { taskVersion } from '../../runtime/version.ts';
import { createPieceSplitter } from './pieces.ts';

export interface VoiceAnswererOptions {
  model: LanguageModel;
  modelRef: string;
  prompt: string;
  promptVersion: number;
  timeoutMs: number;
  telemetry: Telemetry;
}

export function createVoiceAnswerer(options: VoiceAnswererOptions): VoiceAnswerer {
  return {
    version: taskVersion('voice-answer', options.promptVersion, options.prompt, options.modelRef),
    stream: async (input, onPiece, signal) => {
      const startedAt = performance.now();
      const result = streamText({
        model: options.model,
        system: options.prompt,
        prompt: voiceMessage(input),
        // Thinking first would cost the half second the voice can't spare.
        providerOptions: { openai: { reasoningEffort: 'none' } },
        maxRetries: 0,
        abortSignal: AbortSignal.any([signal, AbortSignal.timeout(options.timeoutMs)]),
      });
      const splitter = createPieceSplitter(onPiece);
      let text = '';
      for await (const part of result.textStream) {
        text += part;
        splitter.push(part);
      }
      splitter.end();
      const usage = await result.totalUsage;
      recordCall(options.telemetry, {
        task: 'voice-answer',
        model: options.modelRef,
        inputTokens: usage.inputTokens ?? 0,
        cachedInputTokens: usage.inputTokenDetails.cacheReadTokens ?? 0,
        outputTokens: usage.outputTokens ?? 0,
        startedAt,
      });
      return { text };
    },
  };
}

function voiceMessage(input: VoiceAnswerInput): string {
  return [
    '<meeting>',
    JSON.stringify(input.recent),
    '</meeting>',
    '',
    '<found_in_memory>',
    input.found,
    '</found_in_memory>',
    '',
    '<names>',
    JSON.stringify(input.names),
    '</names>',
    '',
    '<question>',
    JSON.stringify(input.question),
    '</question>',
  ].join('\n');
}
