import { EaraError, type InjectionCheck } from '@eara/core';
import { asData } from '@eara/guard';
import { z } from 'zod';
import { defineTask, promptOf } from '../setup/task.ts';

const InjectionWire = z.object({
  items: z.array(
    z.object({ index: z.number().int(), reason: z.string(), gives_orders: z.boolean() }),
  ),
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
        const verdicts = new Map(wire.items.map((item) => [item.index, item.gives_orders]));

        return texts.map((_, index) => {
          const givesOrders = verdicts.get(index);
          // No verdict isn't a "no".
          if (givesOrders === undefined) {
            throw new EaraError('model_output_invalid', 'instructions: a text has no verdict');
          }
          return givesOrders;
        });
      },
    };
  },
);

const injectionMessage = (texts: readonly string[]) =>
  texts.map((text, index) => asData('item', text, { index })).join('\n\n');
