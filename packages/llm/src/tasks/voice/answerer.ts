import type { VoiceAnswerer, VoiceAnswerInput } from '@eara/core';
import { asData } from '@eara/guard';
import { versionLabel } from '@eara/prompts';
import { streamText } from 'ai';
import type { TaskOptions } from '../../runtime/task.ts';
import { createPieceSplitter } from './pieces.ts';

/** Streamed, so the first words can be said while the rest is written. */
export function createVoiceAnswerer(options: TaskOptions): VoiceAnswerer {
  return {
    version: versionLabel('voice-answer', options.promptVersion, options.prompt, options.modelRef),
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
      options.prompts.record({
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
    asData('meeting', input.recent),
    '',
    asData('found_in_memory', input.found),
    '',
    asData('names', input.names),
    '',
    asData('question', input.question),
  ].join('\n');
}
