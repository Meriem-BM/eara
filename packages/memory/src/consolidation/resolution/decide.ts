import type { EdgeKind, MemoryRecord, ResolveOutput } from '@eara/core';

// Decides what a new record does to the ones it resembles. The model suggests, and this code
// checks it.

export type Resolution =
  | { kind: 'new' }
  | {
      kind: 'supersedes';
      target: MemoryRecord;
      /** Other records it also replaces. */
      alsoReplace: MemoryRecord[];
      /** Records that are newer than it, so they replace it. */
      replacedBy: MemoryRecord[];
    }
  /**
   * It would replace the target, but the target is newer. This happens when an old meeting
   * arrives late, so the target replaces it instead.
   */
  | { kind: 'outdated'; alsoReplace: MemoryRecord[]; replacedBy: MemoryRecord[] }
  | { kind: 'duplicate'; target: MemoryRecord }
  | { kind: 'contradicts' | 'refines' | 'fulfills'; target: MemoryRecord };

/** What to write for a new record. A duplicate has no plan, because nothing new is written. */
export interface ResolutionPlan {
  /** The record it is the next version of, or null when it starts a history of its own. */
  replaces: MemoryRecord | null;
  /** Links from the new record to others. */
  links: { kind: EdgeKind; toId: string }[];
  /** Newer records that replace it. Each gets a link to it. */
  replacedBy: string[];
}

const FULFILLABLE = new Set(['open', 'overdue']);

/**
 * Checks the model's answer against the records it was shown. When it doesn't hold up, the
 * record counts as new, because an extra record does less harm than a wrong link.
 */
export function checkResolution(
  answer: ResolveOutput,
  candidates: readonly MemoryRecord[],
  validFrom: Date,
): Resolution {
  if (answer.result === 'new') return { kind: 'new' };
  const { result, targetId, alsoReplaces = [] } = answer;
  const target = candidates.find(({ id }) => id === targetId);
  if (target === undefined) return { kind: 'new' };
  if (result === 'fulfills' && !canBeFulfilled(target)) return { kind: 'new' };
  if (result !== 'supersedes') return { kind: result, target };

  // What counts is when it was said, not when it arrived. An old meeting that arrives late
  // can't replace what was decided after it.
  const isNewer = (record: MemoryRecord) => record.validFrom > validFrom;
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

const canBeFulfilled = ({ kind, commitmentState }: MemoryRecord): boolean =>
  kind === 'commitment' && FULFILLABLE.has(commitmentState ?? '');
