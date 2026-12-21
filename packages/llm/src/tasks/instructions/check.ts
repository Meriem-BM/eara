import { EaraError, type InstructionCheck } from '@eara/core';
import { asData } from '@eara/guard';
import { z } from 'zod';
import { promptOf, type TaskOptions } from '../../runtime/task.ts';

/** One verdict per text, by its index; `reason` first, to weigh before deciding. */
const InstructionsWire = z.object({
  items: z.array(
    z.object({ index: z.number().int(), reason: z.string(), gives_orders: z.boolean() }),
  ),
});

export function createInstructionCheck(options: TaskOptions): InstructionCheck {
  const prompt = promptOf('instructions', options, InstructionsWire, {
    retries: 1,
    reasoningEffort: 'none',
  });
  return {
    version: prompt.version,
    check: async (texts, signal) => {
      const wire = await prompt.run(
        texts.map((text, index) => asData('item', text, { index })).join('\n\n'),
        { signal },
      );
      const verdicts = new Map(wire.items.map((item) => [item.index, item.gives_orders]));
      // Every text needs its own verdict: a missing one is not read as "no orders".
      if (texts.some((_, index) => !verdicts.has(index))) {
        throw new EaraError('model_output_invalid', 'instructions: a text has no verdict');
      }
      return texts.map((_, index) => verdicts.get(index) === true);
    },
  };
}
