import type { ContradictionChecker, ContradictionCheckInput } from '@eara/core';
import { asData } from '@eara/guard';
import { z } from 'zod';
import { promptOf, type TaskOptions } from '../../runtime/task.ts';

/** Records by number, not id: one token, can't be miscopied. `reason` first, to weigh before deciding. */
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

export function createContradictionChecker(options: TaskOptions): ContradictionChecker {
  const prompt = promptOf('check', options, CheckWire);
  return {
    version: prompt.version,
    check: async (input) => {
      const wire = await prompt.run(checkMessage(input));
      // What code can check, it does: a quote must be words actually said, and the
      // record one that was given. Anything else is dropped, never repaired.
      const conflicts = wire.conflicts.flatMap((conflict) => {
        const record = Number.isInteger(conflict.record)
          ? input.records[conflict.record - 1]
          : undefined;
        const said = input.lines.some((line) => line.text.includes(conflict.quote));
        return record === undefined || !said || conflict.quote.trim() === ''
          ? []
          : [{ recordId: record.id, quote: conflict.quote, confidence: conflict.confidence }];
      });
      return { conflicts };
    },
  };
}

function checkMessage(input: ContradictionCheckInput): string {
  const talk = input.lines.map((line) => ({ speaker: line.speaker, said: line.text }));
  const records = input.records.map((record, index) => ({
    record: index + 1,
    content: record.content,
    decided: record.validFrom.toISOString().slice(0, 10),
  }));
  return [asData('talk', talk), '', asData('records', records)].join('\n');
}
