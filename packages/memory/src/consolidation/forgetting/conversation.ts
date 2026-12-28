import { EaraError, type Scope } from '@eara/core';
import { assertMember } from '../../common/members.ts';
import type { EditDeps } from '../../deps.ts';
import { assertAllowed, threadRefusal } from '../permission.ts';
import { applyRemoval, planRemoval } from './removal.ts';

// Forgets a whole conversation, and every memory that came only from it.

export interface DeleteResult {
  threadId: string;
  episodes: number;
  /** Memories that are gone. */
  retracted: number;
  /** Memories that stay, because they were also said somewhere else. */
  detached: number;
  /** Earlier versions that are current again. */
  reopened: number;
}

/**
 * Someone who can't see the conversation gets the same answer as if it didn't exist, so they
 * never learn about a private meeting. The empty thread stays, so if the same meeting is sent
 * again, nothing is added.
 */
export async function deleteThread(
  deps: EditDeps,
  scope: Scope,
  threadId: string,
): Promise<DeleteResult> {
  const asker = await assertMember(deps, scope);
  const visible = await deps.scopedStore.withScope(scope, (tx) => tx.findVisibleThread(threadId));
  if (visible === null) throw new EaraError('not_found', 'thread not found');

  return deps.systemStore.withSystemScope(scope.workspaceId, async (tx) => {
    await tx.lockWorkspaceForWrite();
    // Read again: its audience may have grown before the lock.
    const thread = (await tx.findThread(threadId)) ?? visible;
    assertAllowed(await threadRefusal(tx, asker, thread));

    const now = deps.clock.now();
    const records = await tx.listRecordsWithSources({ threadId });
    const plan = planRemoval(records, (_, source) => source.threadId === threadId);
    const { reopened } = await applyRemoval(tx, deps, plan, now);
    const episodeIds = await tx.eraseEpisodes({ threadId }, now);
    // A chat keeps its name, because the chat goes on.
    if (isWhole(thread.channel)) await tx.eraseThreadTitle(threadId);

    const received = await tx.listBuffered(thread.channel, thread.externalId);
    await tx.dropBuffered(
      received.map(({ id }) => id),
      now,
    );
    // A saved run may contain what was said here, so it can't continue.
    await tx.expireAgentRuns();
    await tx.forgetInRuns({
      itemIds: [...episodeIds, ...plan.retract.map(({ id }) => id)],
      personId: asker.id,
      words: [],
    });
    return {
      threadId,
      episodes: episodeIds.length,
      retracted: plan.retract.length,
      detached: plan.detach.length,
      reopened,
    };
  });
}

/** A meeting or an email thread can be forgotten whole. A chat can't, because it goes on. */
export const isWhole = (channel: string): boolean => channel === 'meeting' || channel === 'email';
