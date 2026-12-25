import type { AddressChecker, AddressCheckInput } from '@eara/core';
import { asData } from '@eara/guard';
import { z } from 'zod';
import { promptOf, type TaskOptions } from '../setup/task.ts';

const AddressWire = z.object({ reason: z.string(), addressed: z.boolean() });

/** Says if a line was for Eara, when her name was misheard. One try, or the moment has passed. */
export function createAddressChecker(options: TaskOptions): AddressChecker {
  const prompt = promptOf('address', options, AddressWire, { retries: 0, reasoningEffort: 'none' });

  return {
    version: prompt.version,
    check: async (input) => (await prompt.run(addressMessage(input))).addressed,
  };
}

const addressMessage = (input: AddressCheckInput) =>
  [asData('recent', input.recent), '', asData('line', input.line)].join('\n');
