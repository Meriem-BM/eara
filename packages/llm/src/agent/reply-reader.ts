import type { ReplyReader, ReplyReadInput, ReplyReading } from '@eara/core';
import { asData } from '@eara/guard';
import { z } from 'zod';
import { promptOf, type TaskOptions } from '../setup/task.ts';

const ReplyWire = z.object({
  reason: z.string(),
  means: z.enum(['yes', 'no', 'try_again', 'other']),
});

/** What can answer each question. A yes never counts as "try again", nor the other way round. */
const ANSWERS: Record<ReplyReadInput['expecting'], readonly ReplyReading[]> = {
  decision: ['yes', 'no'],
  go_on: ['try_again'],
};

/** Reads a short reply in any language. One try, because someone is waiting in a chat. */
export function createReplyReader(options: TaskOptions): ReplyReader {
  const prompt = promptOf('reply', options, ReplyWire, { retries: 0, reasoningEffort: 'none' });

  return {
    version: prompt.version,
    read: async (input, onCost) => {
      const { means } = await prompt.run(replyMessage(input), { onCost });
      return ANSWERS[input.expecting].includes(means) ? means : 'other';
    },
  };
}

const replyMessage = (input: ReplyReadInput) =>
  [`Expecting: ${input.expecting}`, '', asData('reply', input.reply)].join('\n');
