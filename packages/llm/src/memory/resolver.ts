import type { ResolveInput, ResolveOutput, Resolver } from '@eara/core';
import { asData } from '@eara/guard';
import { z } from 'zod';
import { promptOf, type TaskOptions } from '../setup/task.ts';

// Records are numbered from 1. A number costs one token and is hard to copy wrong, where an id
// costs about twenty. `reason` comes first, so the model thinks before it decides.
const ResolveWire = z.object({
  reason: z.string(),
  result: z.enum(['new', 'duplicate', 'supersedes', 'contradicts', 'refines', 'fulfills']),
  target: z.number().nullable(),
  /** Empty, except for `supersedes`. */
  alsoReplaces: z.array(z.number()),
});

/** Says how a new record relates to the ones memory already has. */
export function createResolver(options: TaskOptions): Resolver {
  const prompt = promptOf('resolve', options, ResolveWire);

  return {
    version: prompt.version,
    classify: async (input) => {
      const wire = await prompt.run(resolutionMessage(input));
      return toResolveOutput(
        wire,
        input.existing.map((record) => record.id),
      );
    },
  };
}

/**
 * Turns the numbers back into ids. A link to a record that isn't there counts as `new`, because
 * a spare record can be merged later and a wrong link gives wrong answers.
 */
function toResolveOutput(wire: z.infer<typeof ResolveWire>, ids: readonly string[]): ResolveOutput {
  const { result, reason } = wire;
  const idOf = (number: number | null) => (number === null ? undefined : ids[number - 1]);

  const targetId = idOf(wire.target);
  if (result === 'new' || targetId === undefined) return { result: 'new', reason };
  if (result !== 'supersedes') return { result, targetId, reason };

  const others = wire.alsoReplaces.flatMap((number) => idOf(number) ?? []);
  const alsoReplaces = [...new Set(others)].filter((id) => id !== targetId);
  return { result, targetId, alsoReplaces, reason };
}

/** Only what the decision needs. */
function resolutionMessage({ candidate, existing }: ResolveInput): string {
  return [
    asData('candidate', {
      kind: candidate.kind,
      content: candidate.content,
      quote: candidate.quote,
      speaker: candidate.speaker,
      validFrom: candidate.validFrom ?? null,
    }),
    '',
    asData(
      'existing_records',
      existing.map((record, index) => ({
        record: index + 1,
        kind: record.kind,
        content: record.content,
        validFrom: record.validFrom.toISOString(),
        commitmentState: record.commitmentState,
      })),
    ),
  ].join('\n');
}
