import type { AddressChecker, AddressCheckInput } from '@eara/core';
import { asData } from '@eara/guard';
import { z } from 'zod';
import { defineTask, promptOf } from '../setup/task.ts';

const AddressWire = z.object({ reason: z.string(), addressed: z.boolean() });

/** Says if a line was for Eara, when its name was misheard. One try, or the moment has passed. */
export const addressChecker = defineTask(
  {
    name: 'addressee-detection',
    // Any longer and the person has already repeated themselves.
    timeoutMs: 1_500,
    retries: 0,
    reasoningEffort: 'none',
    realtime: true,
  },
  (task): AddressChecker => {
    const prompt = promptOf(task, AddressWire);

    return {
      version: prompt.version,
      check: async (input) => (await prompt.run(addressMessage(input))).addressed,
    };
  },
);

const addressMessage = (input: AddressCheckInput) =>
  [asData('recent', input.recent), '', asData('line', input.line)].join('\n');
