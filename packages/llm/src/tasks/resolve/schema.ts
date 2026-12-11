import { ResolveOutput } from '@eara/core';
import { z } from 'zod';

/** Model-facing: a flat object (providers want an object root, not a union). */
export const ResolveWire = z.object({
  result: z.enum(['new', 'duplicate', 'supersedes', 'contradicts', 'refines', 'fulfills']),
  targetId: z.string().nullable(),
  /** supersedes only; [] otherwise. */
  alsoReplaces: z.array(z.string()),
  reason: z.string(),
});
export type ResolveWire = z.infer<typeof ResolveWire>;

/**
 * A link without a usable target id is treated as `new`, the same way memory treats
 * a target outside the candidates: a spare record is recoverable, a wrong link isn't.
 */
export function toResolveOutput(wire: ResolveWire): ResolveOutput {
  const { alsoReplaces, ...link } = wire;
  const parsed = ResolveOutput.safeParse(
    wire.result === 'new'
      ? { result: 'new', reason: wire.reason }
      : wire.result === 'supersedes'
        ? // One malformed extra id shouldn't throw away the main link.
          { ...link, alsoReplaces: alsoReplaces.filter((id) => z.uuid().safeParse(id).success) }
        : link,
  );
  return parsed.success ? parsed.data : { result: 'new', reason: wire.reason };
}
