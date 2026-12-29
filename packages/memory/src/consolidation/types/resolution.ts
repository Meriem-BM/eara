import type { EdgeKind, MemoryRecord } from '@eara/core';
import type { SystemTx } from '@eara/core/system-store';
import type { WriteDeps } from '../../deps.ts';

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

export interface RecordToApply {
  record: Omit<
    Parameters<SystemTx['insertRecord']>[0],
    'id' | 'chainId' | 'version' | 'audienceSetId' | 'recordedAt' | 'extractor'
  >;
  extracted: Parameters<WriteDeps['resolver']['classify']>[0]['candidate'];
  /** Who was in the conversation it comes from. */
  audience: { setId: string; memberIds: readonly string[] };
}

export type AppliedKind = Resolution['kind'];
