import type { MemoryRecord, RecordWithSources, SourceLocation } from '@eara/core';
import type { SystemTx } from '@eara/core/system-store';
import { audienceHash, intersectAudiences } from '../../common/audience.ts';
import type { WriteDeps } from '../../deps.ts';

// Updates records when some of their sources are erased.

export interface RemovalPlan {
  /** Records with no source left. They go too. */
  retract: MemoryRecord[];
  /** Records that still have another source. They stay without the erased ones. */
  detach: {
    record: MemoryRecord;
    episodeIds: string[];
    /** Who can see each source that is left. Only people who can see them all see the record. */
    remainingAudienceSetIds: string[];
  }[];
  /** Records whose current version goes, so the version before it is current again. */
  reopenChains: { chainId: string; version: number }[];
}

/** Decides what happens to each record. Changes nothing. */
export function planRemoval(
  touched: readonly RecordWithSources[],
  isRemoved: (record: MemoryRecord, source: SourceLocation) => boolean,
): RemovalPlan {
  const plan: RemovalPlan = { retract: [], detach: [], reopenChains: [] };
  for (const { record, sources } of touched) {
    if (record.retractedAt !== null) continue;
    const removed = sources.filter((source) => isRemoved(record, source));
    const remaining = sources.filter((source) => !isRemoved(record, source));
    if (removed.length === 0) continue;

    if (remaining.length > 0) {
      plan.detach.push({
        record,
        episodeIds: removed.map(({ episodeId }) => episodeId),
        remainingAudienceSetIds: [...new Set(remaining.map((source) => source.audienceSetId))],
      });
      continue;
    }
    plan.retract.push(record);
    if (record.closedAt === null && record.version > 1) {
      plan.reopenChains.push({ chainId: record.chainId, version: record.version });
    }
  }
  return plan;
}

/** Needs the workspace lock. Returns how many earlier versions are current again. */
export async function applyRemoval(
  tx: SystemTx,
  deps: Pick<WriteDeps, 'ids'>,
  plan: RemovalPlan,
  now: Date,
): Promise<{ reopened: number }> {
  for (const { id } of plan.retract) await tx.retractRecord(id, now);

  for (const { record, episodeIds, remainingAudienceSetIds } of plan.detach) {
    await tx.removeRecordSources(record.id, episodeIds);
    const [only, ...others] = remainingAudienceSetIds;
    // Kept as it is, so that undoing a merge still takes it from whoever wasn't there.
    if (only !== undefined && others.length === 0) {
      if (only !== record.audienceSetId) await tx.setRecordAudience(record.id, only);
      continue;
    }
    const audiences = await Promise.all(
      remainingAudienceSetIds.map((id) => tx.listAudienceMembers(id)),
    );
    const viewers = intersectAudiences(audiences);
    const hash = await audienceHash(viewers);
    const setId = await tx.findOrCreateAudienceSet(deps.ids.uuid(), viewers, hash);
    if (setId !== record.audienceSetId) await tx.setRecordAudience(record.id, setId);
  }

  // This comes after retracting, so if the last two versions both go, the one before them is
  // found.
  let reopened = 0;
  for (const { chainId, version } of plan.reopenChains) {
    const previous = await tx.findPreviousVersion(chainId, version);
    if (previous === null || previous.closedAt === null) continue;
    await tx.reopenRecord(previous.id);
    reopened += 1;
  }
  return { reopened };
}
