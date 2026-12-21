import type { Answerer, AnswerInput } from '@eara/core';
import { asData, asJson } from '@eara/guard';
import { promptOf, type TaskOptions } from '../../runtime/task.ts';
import { AnswerWire, toAnswerOutput } from './schema.ts';

export function createAnswerer(options: TaskOptions): Answerer {
  const prompt = promptOf('answer', options, AnswerWire);
  return {
    version: prompt.version,
    answer: async (input) => {
      const wire = await prompt.run(answerMessage(input));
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
    `Asker: ${asJson(input.askerName)}`,
    `Today: ${input.today.toISOString().slice(0, 10)}`,
    ...(input.asOf === undefined ? [] : [`As of: ${input.asOf.toISOString().slice(0, 10)}`]),
    '',
    asData('question', input.question),
    '',
    asData('items', items),
  ].join('\n');
}
