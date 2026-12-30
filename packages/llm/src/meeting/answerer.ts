import type { VoiceAnswer, VoiceAnswerer, VoiceAnswerInput } from '@eara/core';
import { asData, asJson } from '@eara/guard';
import { streamText, type ToolSet, tool } from 'ai';
import { z } from 'zod';
import { labelOf } from '../setup/prompts.ts';
import { defineTask, recordUsage } from '../setup/task.ts';
import { createPieceSplitter } from './pieces.ts';

/** Only said aloud, as in "About …". A bad one is no reason to fail the request. */
const ANY_TOPIC = 'what you asked';

const HandOver = z.object({
  topic: z
    .string()
    .trim()
    .min(1)
    .max(60)
    .describe(
      'What it is about, to say after "About": "the Fernway price", "that message to Omar".',
    )
    .catch(ANY_TOPIC),
});

const HAND_OVER: ToolSet = {
  hand_over: tool({
    description:
      'Hands the request to the part of you that can work on it while the meeting goes on. Say nothing else.',
    inputSchema: HandOver,
  }),
};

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
          tools: input.canHandOver ? HAND_OVER : {},
          // Thinking first would add a silence people notice.
          providerOptions: { openai: { reasoningEffort: 'none' } },
          maxRetries: 0,
          abortSignal,
          // We throw it below. By default the SDK prints the whole error, request included.
          onError: () => {},
        });

        const splitter = createPieceSplitter(onPiece);
        let text = '';
        let handOver: VoiceAnswer['handOver'] = null;
        for await (const part of result.stream) {
          if (part.type === 'error') throw part.error;
          if (part.type === 'abort') throw abortSignal.reason;
          if (part.type === 'tool-call') handOver = HandOver.parse(part.input);
          if (part.type !== 'text-delta') continue;
          text += part.text;
          splitter.push(part.text);
        }
        splitter.end();

        recordUsage(task, await result.usage, startedAt);
        return { text, handOver };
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
    `Can hand over: ${input.canHandOver ? 'yes' : 'no'}`,
    '',
    `Asker: ${input.asker === null ? 'unknown' : asJson(input.asker)}`,
    asData('question', input.question),
  ].join('\n');
