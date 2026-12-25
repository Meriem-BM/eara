import type { WriteDeps } from '../../deps.ts';
import { isWhole } from './conversation.ts';
import { applyRemoval, planRemoval } from './removal.ts';

// Erases what nobody asked to erase, because its time is up: conversations older than the
// company keeps them, and what only someone who left could see.

type Deps = Pick<WriteDeps, 'systemStore' | 'clock' | 'ids'>;

export interface ExpiryResult {
  episodes: number;
  /** Questions people asked, with their answers. */
  answers: number;
}

/** How many we erase at once, so a long history doesn't keep the database busy. */
const AT_ONCE = 500;

/**
 * Erases the words of old conversations, and old answers. What we learned from them stays, but
 * without a quote.
 */
export async function expireConversations(
  { systemStore, clock }: Deps,
  workspaceId: string,
  before: Date,
  atOnce = AT_ONCE,
): Promise<ExpiryResult> {
  const episodes = await untilDone(atOnce, () =>
    systemStore.withSystemScope(workspaceId, async (tx) => {
      await tx.lockWorkspaceForWrite();
      const expired = await tx.expireEpisodes(before, clock.now(), atOnce);
      for (const threadId of expired.emptied) {
        const thread = await tx.findThread(threadId);
        if (thread !== null && isWhole(thread.channel)) await tx.eraseThreadTitle(threadId);
      }
      return expired.episodes;
    }),
  );
  const answers = await untilDone(atOnce, () =>
    systemStore.withSystemScope(workspaceId, (tx) => tx.deleteAgentRuns({ before, limit: atOnce })),
  );
  return { episodes, answers };
}

/**
 * Erases what only this person could see, and everything they asked. What others can see stays,
 * with their name on it. Returns false if they came back, if they left after `before`, or if it
 * was already done.
 */
export function eraseRemovedMember(
  deps: Deps,
  workspaceId: string,
  personId: string,
  before: Date,
): Promise<boolean> {
  return deps.systemStore.withSystemScope(workspaceId, async (tx) => {
    await tx.lockWorkspaceForWrite();
    if (!(await tx.wasRemovedBefore(personId, before))) return false;

    const now = deps.clock.now();
    const audienceSetIds = await tx.listAudiencesOnlySeenBy(personId);
    // These records go completely. If only some of their sources went, others could see the rest.
    const records = await tx.listRecordsWithSources({ audienceSetIds });
    const everything = planRemoval(records, () => true);
    await applyRemoval(tx, deps, everything, now);
    for (const threadId of await tx.listThreadIdsSeenBy(audienceSetIds)) {
      await tx.eraseThreadTitle(threadId);
    }
    await tx.eraseEpisodes({ audienceSetIds }, now);
    await tx.deleteBufferedFrom(personId);
    await tx.deleteAgentRuns({ personId });
    await tx.finishRemoval(personId);
    return true;
  });
}

/** Repeats until there is less than a full batch left. Returns how many in total. */
async function untilDone(atOnce: number, batch: () => Promise<number>): Promise<number> {
  let total = 0;
  for (;;) {
    const done = await batch();
    total += done;
    if (done < atOnce) return total;
  }
}
