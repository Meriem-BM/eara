import type { VoiceAnswerer, VoiceAnswerInput } from '@eara/core';
import { asData } from '@eara/guard';
import { streamText } from 'ai';
import { labelOf } from '../setup/prompts.ts';
import type { TaskOptions } from '../setup/task.ts';
import { createPieceSplitter } from './pieces.ts';

const TASK = 'voice-answer';

/** Answers out loud. It streams, so Eara can start to speak while the rest is written. */
export function createVoiceAnswerer(options: TaskOptions): VoiceAnswerer {
  const { model, modelRef, prompt, timeoutMs, prompts } = options;

  return {
    version: labelOf(TASK, options),

    stream: (input, onPiece, signal) =>
      // One try, because a second one would say the start again.
      prompts.withRetries(
        { task: TASK, modelRef, timeoutMs, retries: 0, signal },
        async (abortSignal) => {
          const startedAt = performance.now();
          const result = streamText({
            model,
            system: prompt,
            prompt: voiceMessage(input),
            // Thinking first would add a silence people notice.
            providerOptions: { openai: { reasoningEffort: 'none' } },
            maxRetries: 0,
            abortSignal,
            // We throw it below. By default the SDK prints the whole error, request included.
            onError: () => {},
          });

          const splitter = createPieceSplitter(onPiece);
          let text = '';
          for await (const part of result.fullStream) {
            if (part.type === 'error') throw part.error;
            if (part.type === 'abort') throw abortSignal.reason;
            if (part.type !== 'text-delta') continue;
            text += part.text;
            splitter.push(part.text);
          }
          splitter.end();

          const usage = await result.totalUsage;
          prompts.record({
            task: TASK,
            model: modelRef,
            inputTokens: usage.inputTokens ?? 0,
            cachedInputTokens: usage.inputTokenDetails.cacheReadTokens ?? 0,
            outputTokens: usage.outputTokens ?? 0,
            startedAt,
          });
          return { text };
        },
      ),
  };
}

const voiceMessage = (input: VoiceAnswerInput) =>
  [
    asData('meeting', input.recent),
    '',
    asData('found_in_memory', input.found),
    '',
    asData('names', input.names),
    '',
    asData('question', input.question),
  ].join('\n');
