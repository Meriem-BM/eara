import type { ReplyReader, ReplyReadInput, ReplyReading } from '@eara/core';
import { asData } from '@eara/guard';
import { z } from 'zod';
import { promptOf, type TaskOptions } from '../../runtime/task.ts';

/** `reason` first, to weigh before deciding. */
const ReplyWire = z.object({
  reason: z.string(),
  means: z.enum(['yes', 'no', 'try_again', 'other']),
});

/** What each question can be answered with: a yes is never a "go on", nor the reverse. */
const ANSWERS: Record<ReplyReadInput['expecting'], readonly ReplyReading[]> = {
  decision: ['yes', 'no'],
  go_on: ['try_again'],
};

export function createReplyReader(options: TaskOptions): ReplyReader {
  const prompt = promptOf('reply', options, ReplyWire, { retries: 1, reasoningEffort: 'none' });
  return {
    version: prompt.version,
    read: async (input) => {
      const wire = await prompt.run(
        [`Expecting: ${input.expecting}`, '', asData('reply', input.reply)].join('\n'),
      );
      return ANSWERS[input.expecting].includes(wire.means) ? wire.means : 'other';
    },
  };
}
