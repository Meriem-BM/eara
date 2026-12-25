import type { VoiceAnswerer, VoiceAnswerInput } from '@eara/core';
import { asData } from '@eara/guard';
import { streamText } from 'ai';
import { labelOf } from '../setup/prompts.ts';
import { defineTask, recordUsage } from '../setup/task.ts';
import { createPieceSplitter } from './pieces.ts';

/** Answers out loud. It streams, so Eara can start to speak while the rest is written. */
export const voiceAnswerer = defineTask(
  {
    name: 'voice-answer',
    // One try, because a second one would say the start again.
    retries: 0,
    realtime: true,
  },
  (task): VoiceAnswerer => ({
    version: labelOf(task.name, task),

    stream: (input, onPiece, signal) =>
      task.prompts.withRetries({ ...task, task: task.name, signal }, async (abortSignal) => {
        const startedAt = performance.now();
        const result = streamText({
          model: task.model,
          system: task.prompt,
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

        recordUsage(task, await result.totalUsage, startedAt);
        return { text };
      }),
  }),
);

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
