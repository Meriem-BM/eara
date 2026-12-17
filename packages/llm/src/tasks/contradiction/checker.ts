import type { ContradictionChecker, ContradictionCheckInput } from '@eara/core';
import type { LanguageModel } from 'ai';
import { z } from 'zod';
import { callStructured } from '../../runtime/structured-call.ts';
import type { Telemetry } from '../../runtime/telemetry.ts';
import { taskVersion } from '../../runtime/version.ts';

export interface CheckerOptions {
  model: LanguageModel;
  modelRef: string;
  prompt: string;
  promptVersion: number;
  timeoutMs: number;
  telemetry: Telemetry;
}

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

export function createContradictionChecker(options: CheckerOptions): ContradictionChecker {
  return {
    version: taskVersion('check', options.promptVersion, options.prompt, options.modelRef),
    check: async (input) => {
      const wire = await callStructured({
        task: 'check',
        model: options.model,
        modelRef: options.modelRef,
        system: options.prompt,
        userMessage: checkMessage(input),
        schema: CheckWire,
        timeoutMs: options.timeoutMs,
        telemetry: options.telemetry,
      });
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
  return [
    '<talk>',
    JSON.stringify(talk),
    '</talk>',
    '',
    '<records>',
    JSON.stringify(records),
    '</records>',
  ].join('\n');
}
