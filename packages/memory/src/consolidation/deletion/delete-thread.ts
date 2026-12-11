import { EaraError, type Scope } from '@eara/core';
import { audienceHash, intersectAudiences } from '../../common/audience.ts';
import type { WriteDeps } from '../../deps.ts';
import { planThreadDeletion } from './plan.ts';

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
