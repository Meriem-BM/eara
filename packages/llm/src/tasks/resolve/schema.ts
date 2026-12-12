import type { ResolveOutput } from '@eara/core';
import { z } from 'zod';

/**
 * Model-facing: a flat object (providers want an object root, not a union). Records
 * are numbered from 1 instead of shown by id: a number costs one token and can't be
 * miscopied, where a uuid costs about twenty. `reason` comes first so the model
 * weighs the records before it commits to a result.
 */
export const ResolveWire = z.object({
  reason: z.string(),
  result: z.enum(['new', 'duplicate', 'supersedes', 'contradicts', 'refines', 'fulfills']),
  target: z.number().nullable(),
  /** supersedes only; [] otherwise. */
  alsoReplaces: z.array(z.number()),
});
export type ResolveWire = z.infer<typeof ResolveWire>;

/**
 * Maps record numbers back to ids. A link without a known record is treated as `new`,
 * the same way memory treats a target outside the candidates: a spare record is
 * recoverable, a wrong link isn't.
 */
export function toResolveOutput(wire: ResolveWire, ids: readonly string[]): ResolveOutput {
  const idOf = (number: number | null) =>
    number !== null && Number.isInteger(number) ? ids[number - 1] : undefined;
  const targetId = idOf(wire.target);
  if (wire.result === 'new' || targetId === undefined)
    return { result: 'new', reason: wire.reason };
  if (wire.result !== 'supersedes') return { result: wire.result, targetId, reason: wire.reason };
  const alsoReplaces = wire.alsoReplaces.flatMap((number) => {
    const id = idOf(number);
    return id === undefined || id === targetId ? [] : [id];
  });
  return {
    result: 'supersedes',
    targetId,
    alsoReplaces: [...new Set(alsoReplaces)],
    reason: wire.reason,
  };
}
