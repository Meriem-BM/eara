import type { SystemTx } from '@eara/core/system-store';
import { audienceHash } from '../common/audience.ts';
import type { WriteDeps } from '../deps.ts';
import { uniqueSorted } from '../utils/lists.ts';

// Shows someone new what the whole company was told before they joined, like the founder's
// interview.

/** How many of each the person can see now and couldn't before. */
export interface ShareResult {
  threads: number;
  episodes: number;
  records: number;
}

type Deps = Pick<WriteDeps, 'systemStore' | 'ids'>;

/** Adds the person to an audience. Returns null when they were already in it. */
type WithPerson = (audienceSetId: string) => Promise<string | null>;

/** This only ever adds the person, so running it again changes nothing. */
export function shareCompanyKnowledge(
  deps: Deps,
  workspaceId: string,
  personId: string,
): Promise<ShareResult> {
  return deps.systemStore.withSystemScope(workspaceId, async (tx) => {
    await tx.lockWorkspaceForWrite();
    const withPerson = audiencesWith(tx, deps, personId);
    const result: ShareResult = { threads: 0, episodes: 0, records: 0 };

    for (const thread of await tx.listCompanyThreads()) {
      await shareThread(tx, withPerson, thread, result);
      // The records come second, because they depend on who can see the episodes.
      await shareRecords(tx, withPerson, thread.id, personId, result);
    }
    return result;
  });
}

async function shareThread(
  tx: SystemTx,
  withPerson: WithPerson,
  thread: { id: string; audienceSetId: string },
  result: ShareResult,
): Promise<void> {
  const threadSet = await withPerson(thread.audienceSetId);
  if (threadSet !== null) {
    await tx.setThreadAudience(thread.id, threadSet);
    result.threads += 1;
  }
  for (const episode of await tx.listThreadEpisodes(thread.id)) {
    const episodeSet = await withPerson(episode.audienceSetId);
    if (episodeSet === null) continue;
    await tx.setEpisodeAudience(episode.id, episodeSet);
    result.episodes += 1;
  }
}

/**
 * The person gets a record only if they can see all of its sources. One that also comes from a
 * private meeting stays with the people who were there.
 */
async function shareRecords(
  tx: SystemTx,
  withPerson: WithPerson,
  threadId: string,
  personId: string,
  result: ShareResult,
): Promise<void> {
  for (const { record, sources } of await tx.listRecordsWithSources({ threadId })) {
    if (record.retractedAt !== null) continue;
    if (!(await seesEvery(tx, sources, personId))) continue;
    const recordSet = await withPerson(record.audienceSetId);
    if (recordSet === null) continue;
    await tx.setRecordAudience(record.id, recordSet);
    result.records += 1;
  }
}

async function seesEvery(
  tx: SystemTx,
  sources: readonly { audienceSetId: string }[],
  personId: string,
): Promise<boolean> {
  for (const { audienceSetId } of sources) {
    if (!(await tx.listAudienceMembers(audienceSetId)).includes(personId)) return false;
  }
  return true;
}

function audiencesWith(tx: SystemTx, { ids }: Deps, personId: string): WithPerson {
  return async (audienceSetId) => {
    const members = await tx.listAudienceMembers(audienceSetId);
    if (members.includes(personId)) return null;
    const wider = uniqueSorted([...members, personId]);
    return tx.findOrCreateAudienceSet(ids.uuid(), wider, await audienceHash(wider));
  };
}
