import type { Answerer, AnswerInput } from '@eara/core';
import type { LanguageModel } from 'ai';
import { callStructured } from '../../runtime/structured-call.ts';
import type { Telemetry } from '../../runtime/telemetry.ts';
import { taskVersion } from '../../runtime/version.ts';
import { AnswerWire, toAnswerOutput } from './schema.ts';

export interface AnswererOptions {
  model: LanguageModel;
  modelRef: string;
  prompt: string;
  promptVersion: number;
  timeoutMs: number;
  telemetry: Telemetry;
}

export function createAnswerer(options: AnswererOptions): Answerer {
  return {
    version: taskVersion('answer', options.promptVersion, options.prompt, options.modelRef),
    answer: async (input) => {
      const wire = await callStructured({
        task: 'answer',
        model: options.model,
        modelRef: options.modelRef,
        system: options.prompt,
        userMessage: answerMessage(input),
        schema: AnswerWire,
        timeoutMs: options.timeoutMs,
        telemetry: options.telemetry,
      });
      return toAnswerOutput(
        wire,
        input.items.map((item) => item.id),
      );
    },
  };
}

/**
 * Question and memory are data: delimited, items as JSON so their text can't break the
 * framing. Items are numbered rather than shown by id, and the JSON is compact: both
 * are paid for on every question.
 */
function answerMessage(input: AnswerInput): string {
  const items = input.items.map((item, index) => ({
    item: index + 1,
    type: item.type,
    text: item.text,
  }));
  return [
    `Asker: ${input.askerName}`,
    `Today: ${input.today.toISOString().slice(0, 10)}`,
    ...(input.asOf === undefined ? [] : [`As of: ${input.asOf.toISOString().slice(0, 10)}`]),
    '',
    '<question>',
    input.question,
    '</question>',
    '',
    '<items>',
    JSON.stringify(items),
    '</items>',
  ].join('\n');
}
