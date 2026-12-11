import type { Answerer, AnswerInput } from '@eara/core';
import type { LanguageModel } from 'ai';
import { callStructured } from '../../runtime/structured-call.ts';
import type { Telemetry } from '../../runtime/telemetry.ts';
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
    version: `answer@v${options.promptVersion}/${options.modelRef}`,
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
      return toAnswerOutput(wire);
    },
  };
}

/** Question and memory are data: delimited, items as JSON so their text can't break the framing. */
function answerMessage(input: AnswerInput): string {
  const items = input.items.map((item) => ({ id: item.id, type: item.type, text: item.text }));
  return [
    `Asker: ${input.askerName}`,
    `Today: ${input.today.toISOString().slice(0, 10)}`,
    '',
    '<question>',
    input.question,
    '</question>',
    '',
    '<items>',
    JSON.stringify(items, null, 2),
    '</items>',
  ].join('\n');
}
