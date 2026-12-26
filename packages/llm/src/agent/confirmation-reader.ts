import type { Confirmation, ConfirmationInput, ConfirmationReader } from '@eara/core';
import { asData } from '@eara/guard';
import { z } from 'zod';
import { defineTask, promptOf } from '../setup/task.ts';

const ConfirmationWire = z.object({
  reason: z.string(),
  means: z.enum(['yes', 'no', 'try_again', 'other']),
});

/** What can answer each question. A yes never counts as "try again", nor the other way round. */
const ANSWERS: Record<ConfirmationInput['expecting'], readonly Confirmation[]> = {
  decision: ['yes', 'no'],
  go_on: ['try_again'],
};

/** Reads a short reply in any language. One try, because someone is waiting in a chat. */
export const confirmationReader = defineTask(
  {
    name: 'confirmation',
    // After this the reply is read as an ordinary message.
    timeoutMs: 3_000,
    retries: 0,
    reasoningEffort: 'none',
  },
  (task): ConfirmationReader => {
    const prompt = promptOf(task, ConfirmationWire);

    return {
      version: prompt.version,
      read: async (input, onCost) => {
        const { means } = await prompt.run(confirmationMessage(input), { onCost });
        return ANSWERS[input.expecting].includes(means) ? means : 'other';
      },
    };
  },
);

const confirmationMessage = (input: ConfirmationInput) =>
  [`Expecting: ${input.expecting}`, '', asData('reply', input.reply)].join('\n');
