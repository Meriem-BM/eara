import type { MemoryRecord, RecordWithSources } from '@eara/core';

/** What deleting a thread does to each record, decided without the database. */
export interface DeletionPlan {
  /** Records whose only sources are in the deleted thread. */
  retract: MemoryRecord[];
  /** Records that keep other sources: drop this thread's sources and recompute the audience. */
  detach: Array<{
    record: MemoryRecord;
    episodeIds: string[];
    /** Audiences of the sources that remain; the new audience is their intersection. */
    remainingAudienceSetIds: string[];
  }>;
  /**
   * Retracted records that were the current version of their chain: the previous
   * version must become current again. Look it up AFTER retracting, so a chain
   * whose last two versions both came from this thread walks back past both.
   */
  reopenChains: Array<{ chainId: string; version: number }>;
}

export function planThreadDeletion(
  threadId: string,
  touched: readonly RecordWithSources[],
): DeletionPlan {
  const plan: DeletionPlan = { retract: [], detach: [], reopenChains: [] };
  for (const { record, sources } of touched) {
    if (record.retractedAt !== null) continue;
    const fromThread = sources.filter((source) => source.threadId === threadId);
    const remaining = sources.filter((source) => source.threadId !== threadId);
    if (fromThread.length === 0) continue;

    if (remaining.length === 0) {
      plan.retract.push(record);
      if (record.validTo === null && record.version > 1) {
        plan.reopenChains.push({ chainId: record.chainId, version: record.version });
      }
    } else {
      plan.detach.push({
        record,
        episodeIds: fromThread.map((source) => source.episodeId),
        remainingAudienceSetIds: [...new Set(remaining.map((source) => source.audienceSetId))],
      });
    }
  }
  return plan;
}
