import type { EdgeKind, MemoryRecord, ResolveOutput } from '@eara/core';

/** A resolver answer after code has checked it against the candidates it was shown. */
export type Resolution =
  | { kind: 'new' }
  | {
      kind: 'supersedes';
      target: MemoryRecord;
      /** Records from other chains the change also replaces (linked, not closed). */
      alsoReplace: MemoryRecord[];
      /** Records the resolver named that are newer than the new one: they replace it. */
      replacedBy: MemoryRecord[];
    }
  | {
      /**
       * The resolver called it a change, but the target is newer: a meeting ingested
       * late. The new record is the older statement, so the target replaces it (a link).
       */
      kind: 'outdated';
      alsoReplace: MemoryRecord[];
      replacedBy: MemoryRecord[];
    }
  | {
      kind: 'duplicate' | 'contradicts' | 'refines' | 'fulfills';
      target: MemoryRecord;
    };

const FULFILLABLE = new Set(['open', 'overdue']);

/**
 * The target must be one of the candidates (never trust a model-chosen
 * id), and `fulfills` must point at an unfinished commitment. Anything else is
 * treated as `new`: a spare record is recoverable, a wrong link is a wrong answer.
 */
export function checkResolution(
  output: ResolveOutput,
  candidates: readonly MemoryRecord[],
  validFrom: Date,
): Resolution {
  if (output.result === 'new') return { kind: 'new' };
  const target = candidates.find((candidate) => candidate.id === output.targetId);
  if (target === undefined) return { kind: 'new' };
  if (
    output.result === 'fulfills' &&
    (target.kind !== 'commitment' || !FULFILLABLE.has(target.commitmentState ?? ''))
  ) {
    return { kind: 'new' };
  }
  if (output.result === 'supersedes') {
    const wanted = new Set(output.alsoReplaces ?? []);
    const others = candidates.filter(
      (candidate) => wanted.has(candidate.id) && candidate.id !== target.id,
    );
    // Order by validity, not by arrival: a meeting ingested late must not replace
    // what was decided after it, whatever the resolver says.
    const isNewer = (record: MemoryRecord) => record.validFrom > validFrom;
    const alsoReplace = others.filter((record) => !isNewer(record));
    const replacedBy = others.filter(isNewer);
    return isNewer(target)
      ? { kind: 'outdated', alsoReplace, replacedBy: [target, ...replacedBy] }
      : { kind: 'supersedes', target, alsoReplace, replacedBy };
  }
  return { kind: output.result, target };
}

/** What to write for one resolved candidate. */
export interface ResolutionPlan {
  insert: { chainId: string } | null;
  /** Add the candidate's quote as a source of this existing record. */
  addSourceTo: string | null;
  /** End the target's validity at the new record's valid_from. */
  closeTarget: string | null;
  edge: { kind: EdgeKind; toId: string } | null;
  /** Other records the new one replaces: a supersedes link each, no valid_to. */
  alsoSupersede: string[];
  /** Newer records that replace the new one: a supersedes link from each. */
  replacedBy: string[];
}

export function planResolution(resolution: Resolution, newChainId: string): ResolutionPlan {
  const plan: ResolutionPlan = {
    insert: { chainId: newChainId },
    addSourceTo: null,
    closeTarget: null,
    edge: null,
    alsoSupersede: [],
    replacedBy: [],
  };
  if (resolution.kind === 'new') return plan;
  const ids = (records: readonly MemoryRecord[]) => records.map((record) => record.id);
  if (resolution.kind === 'outdated') {
    // Its own chain, never closed: if the newer records are retracted, it is current again.
    return {
      ...plan,
      alsoSupersede: ids(resolution.alsoReplace),
      replacedBy: ids(resolution.replacedBy),
    };
  }

  const { target } = resolution;
  switch (resolution.kind) {
    case 'duplicate':
      return { ...plan, insert: null, addSourceTo: target.id };
    case 'supersedes':
      return {
        ...plan,
        insert: { chainId: target.chainId },
        closeTarget: target.id,
        edge: { kind: 'supersedes', toId: target.id },
        // Linked, not closed: retracting the new record then undoes it with no extra
        // bookkeeping, because "current" also checks for a live superseding link.
        alsoSupersede: ids(resolution.alsoReplace),
        replacedBy: ids(resolution.replacedBy),
      };
    case 'contradicts':
    case 'refines':
      return { ...plan, edge: { kind: resolution.kind, toId: target.id } };
    case 'fulfills':
      return { ...plan, edge: { kind: 'fulfills', toId: target.id } };
  }
}
