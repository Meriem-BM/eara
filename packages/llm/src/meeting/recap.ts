import type { RecapInput, RecapWriter } from '@eara/core';
import { asData, asJson } from '@eara/guard';
import { z } from 'zod';
import { defineTask, promptOf } from '../setup/task.ts';

const Part = z
  .string()
  .nullable()
  .transform((text) => text?.trim() || null);

const RecapWire = z.object({
  subject: z.string(),
  opening: z.string(),
  yours: z.array(z.string()),
  others: Part,
  open: Part,
});

/** Writes one person the email they get after a meeting. */
export const recapWriter = defineTask(
  { name: 'recap', timeoutMs: 40_000, retries: 1, reasoningEffort: 'low' },
  (task): RecapWriter => {
    const prompt = promptOf(task, RecapWire);

    return {
      version: prompt.version,
      write: (input) => prompt.run(recapMessage(input)),
    };
  },
);

const recapMessage = ({ call, noted, reader, problems }: RecapInput) => {
  const { title, startedAt, people, lines } = call;
  return [
    asData('call', { title, date: startedAt.toISOString().slice(0, 10), people, lines }),
    asData('noted', noted),
    `Reader: ${asJson(reader)}`,
    ...(problems.length === 0 ? [] : [asData('problems', problems)]),
  ].join('\n\n');
};
