import type { ContradictionChecker, ContradictionCheckInput } from '@eara/core';
import { asData } from '@eara/guard';
import { z } from 'zod';
import { defineTask, promptOf } from '../setup/task.ts';

// Records are numbered from 1, which is hard to copy wrong.
const CheckWire = z.object({
  conflicts: z.array(
    z.object({
      reason: z.string(),
      record: z.number(),
      quote: z.string(),
      confidence: z.number().min(0).max(1),
    }),
  ),
});

/** Finds where people in a meeting state something that has changed. */
export const contradictionChecker = defineTask(
  { name: 'contradiction-check' },
  (task): ContradictionChecker => {
    const prompt = promptOf(task, CheckWire);

    return {
      version: prompt.version,
      check: async (input) => {
        const wire = await prompt.run(checkMessage(input));

        // Only words that were really said, about a record we gave.
        const conflicts = wire.conflicts.flatMap(({ record: number, quote, confidence }) => {
          const record = input.records[number - 1];
          const wasSaid =
            quote.trim() !== '' && input.lines.some((line) => line.text.includes(quote));
          return record === undefined || !wasSaid
            ? []
            : [{ recordId: record.id, quote, confidence }];
        });
        return { conflicts };
      },
    };
  },
);

function checkMessage({ lines, records }: ContradictionCheckInput): string {
  return [
    asData(
      'talk',
      lines.map((line) => ({ speaker: line.speaker, said: line.text })),
    ),
    '',
    asData(
      'records',
      records.map((record, index) => ({
        record: index + 1,
        content: record.content,
        decided: record.validFrom.toISOString().slice(0, 10),
      })),
    ),
  ].join('\n');
}
