import type { MemoryRecord, ResolveOutput } from '@eara/core';
import type { Resolution, ResolutionPlan } from '../types/resolution.ts';

// Decides what a new record does to the ones it resembles. The model suggests, and this code
// checks it.

const FULFILLABLE = new Set(['open', 'overdue']);

/**
 * Checks the model's answer against the records it was shown. When it doesn't hold up, the
 * record counts as new, because an extra record does less harm than a wrong link.
 */
export function checkResolution(
  answer: ResolveOutput,
  candidates: readonly MemoryRecord[],
  saidAt: Date,
): Resolution {
  if (answer.result === 'new') return { kind: 'new' };
  const { result, targetId, alsoReplaces = [] } = answer;
  const target = candidates.find(({ id }) => id === targetId);
  if (target === undefined) return { kind: 'new' };
  if (result === 'fulfills' && !canBeFulfilled(target)) return { kind: 'new' };
  if (result !== 'supersedes') return { kind: result, target };

  // What counts is when it was said, not when it arrived. An old meeting that arrives late
  // can't replace what was decided after it.
  const isNewer = (record: MemoryRecord) => record.saidAt > saidAt;
  const others = candidates.filter(({ id }) => id !== target.id && alsoReplaces.includes(id));
  const alsoReplace = others.filter((record) => !isNewer(record));
  const replacedBy = others.filter(isNewer);
  return isNewer(target)
    ? { kind: 'outdated', alsoReplace, replacedBy: [target, ...replacedBy] }
    : { kind: 'supersedes', target, alsoReplace, replacedBy };
}

export function planResolution(
  resolution: Exclude<Resolution, { kind: 'duplicate' }>,
): ResolutionPlan {
  switch (resolution.kind) {
    case 'new':
      return { replaces: null, links: [], replacedBy: [] };
    case 'supersedes':
      return {
        replaces: resolution.target,
        links: [resolution.target, ...resolution.alsoReplace].map(supersedes),
        replacedBy: resolution.replacedBy.map(({ id }) => id),
      };
    case 'outdated':
      return {
        replaces: null,
        links: resolution.alsoReplace.map(supersedes),
        replacedBy: resolution.replacedBy.map(({ id }) => id),
      };
    case 'contradicts':
    case 'refines':
    case 'fulfills':
      return {
        replaces: null,
        links: [{ kind: resolution.kind, toId: resolution.target.id }],
        replacedBy: [],
      };
  }
}

/**
 * A link is enough to replace a record, so records from other histories are never closed. If
 * the new record is forgotten later, they become current again by themselves.
 */
const supersedes = ({ id }: MemoryRecord) => ({ kind: 'supersedes' as const, toId: id });

export const canBeFulfilled = ({ kind, commitmentState }: MemoryRecord): boolean =>
  kind === 'commitment' && FULFILLABLE.has(commitmentState ?? '');
