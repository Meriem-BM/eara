import type { AddressChecker, AddressCheckInput } from '@eara/core';
import { asData } from '@eara/guard';
import { z } from 'zod';
import { promptOf, type TaskOptions } from '../../runtime/task.ts';

/** `reason` first, to weigh before deciding. */
const AddressWire = z.object({ reason: z.string(), addressed: z.boolean() });

export function createAddressChecker(options: TaskOptions): AddressChecker {
  // A late answer to "was that for me?" is no answer: the moment has passed.
  const prompt = promptOf('address', options, AddressWire, { retries: 0, reasoningEffort: 'none' });
  return {
    version: prompt.version,
    check: async (input) => {
      const wire = await prompt.run(addressMessage(input));
      return wire.addressed;
    },
  };
}

function addressMessage(input: AddressCheckInput): string {
  return [asData('recent', input.recent), '', asData('line', input.line)].join('\n');
}
