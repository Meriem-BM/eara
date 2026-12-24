import { EaraError, type InstructionCheck } from '@eara/core';
import { asData } from '@eara/guard';
import { z } from 'zod';
import { promptOf, type TaskOptions } from '../setup/task.ts';

const InstructionsWire = z.object({
  items: z.array(
    z.object({ index: z.number().int(), reason: z.string(), gives_orders: z.boolean() }),
  ),
});

/** Spots texts that try to give the agent orders, in any language. */
export function createInstructionCheck(options: TaskOptions): InstructionCheck {
  const prompt = promptOf('instructions', options, InstructionsWire, {
    retries: 1,
    reasoningEffort: 'none',
  });

  return {
    version: prompt.version,
    check: async (texts, runOptions) => {
      const wire = await prompt.run(instructionsMessage(texts), runOptions);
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
}

const instructionsMessage = (texts: readonly string[]) =>
  texts.map((text, index) => asData('item', text, { index })).join('\n\n');
