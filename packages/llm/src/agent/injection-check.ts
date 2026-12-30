import { EaraError, type InjectionCheck } from '@eara/core';
import { asData } from '@eara/guard';
import { z } from 'zod';
import { defineTask, promptOf } from '../setup/task.ts';

/**
 * Somebody waits while this is written, so only an order gets a reason. The clean ones are listed
 * too, which shows that every text was read.
 */
const InjectionWire = z.object({
  orders: z.array(z.object({ index: z.number().int(), reason: z.string() })),
  clean: z.array(z.number().int()),
});

/** Spots texts that try to give the agent orders, in any language. */
export const injectionCheck = defineTask(
  {
    name: 'instructions',
    // Part of a step's own time. After this the texts count as unchecked.
    timeoutMs: 5_000,
    retries: 1,
    reasoningEffort: 'none',
  },
  (task): InjectionCheck => {
    const prompt = promptOf(task, InjectionWire);

    return {
      version: prompt.version,
      check: async (texts, runOptions) => {
        const wire = await prompt.run(injectionMessage(texts), runOptions);
        const orders = new Set(wire.orders.map(({ index }) => index));
        const clean = new Set(wire.clean);

        return texts.map((_, index) => {
          if (orders.has(index)) return true;
          // No verdict isn't a "no".
          if (!clean.has(index)) {
            throw new EaraError('model_output_invalid', 'instructions: a text has no verdict');
          }
          return false;
        });
      },
    };
  },
);

const injectionMessage = (texts: readonly string[]) =>
  texts.map((text, index) => asData('item', text, { index })).join('\n\n');
