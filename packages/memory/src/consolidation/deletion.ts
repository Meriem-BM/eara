import { EaraError, type MemoryRecord, type RecordWithSources, type Scope } from '@eara/core';
import { audienceHash, intersectAudiences } from '../common/audience.ts';
import type { WriteDeps } from '../deps.ts';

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

export interface DeleteResult {
  threadId: string;
  episodes: number;
  retracted: number;
  detached: number;
  reopened: number;
}

type Deps = Pick<WriteDeps, 'scopedStore' | 'systemStore' | 'clock' | 'ids'>;

/**
 * Allowed for anyone who can see the thread. Someone who
 * can't gets not_found, the same answer as for a thread that doesn't exist, so a
 * private meeting's existence is never confirmed.
 */
export async function deleteThread(
  deps: Deps,
  scope: Scope,
  threadId: string,
): Promise<DeleteResult> {
  const visible = await deps.scopedStore.withScope(scope, (tx) => tx.findVisibleThread(threadId));
  if (visible === null) throw new EaraError('not_found', 'thread not found');

  return deps.systemStore.withSystemScope(scope.workspaceId, async (tx) => {
    await tx.lockWorkspaceForWrite();
    // A paused or failed run may hold what this thread said: it can't resume with it.
    await tx.expireAgentRuns();
    const now = deps.clock.now();
    const plan = planThreadDeletion(threadId, await tx.listRecordsSourcedFromThread(threadId));
    const episodes = await tx.softDeleteThreadEpisodes(threadId, now);

    for (const record of plan.retract) await tx.retractRecord(record.id, now);

    for (const { record, episodeIds, remainingAudienceSetIds } of plan.detach) {
      await tx.removeRecordSources(record.id, episodeIds);
      const members = intersectAudiences(
        await Promise.all(remainingAudienceSetIds.map((setId) => tx.listAudienceMembers(setId))),
      );
      const setId = await tx.findOrCreateAudienceSet(
        deps.ids.uuid(),
        members,
        await audienceHash(members),
      );
      if (setId !== record.audienceSetId) await tx.setRecordAudience(record.id, setId);
    }

    // After retracting, so the walk back skips every version this thread produced.
    let reopened = 0;
    for (const { chainId, version } of plan.reopenChains) {
      const previous = await tx.findPreviousVersion(chainId, version);
      if (previous !== null && previous.validTo !== null) {
        await tx.reopenRecord(previous.id);
        reopened += 1;
      }
    }

    return {
      threadId,
      episodes,
      retracted: plan.retract.length,
      detached: plan.detach.length,
      reopened,
    };
  });
}
