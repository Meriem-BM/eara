import type { SystemTx } from '@eara/core/system-store';
import { audienceHash } from '../common/audience.ts';
import type { WriteDeps } from '../deps.ts';
import { uniqueSorted } from '../utils/lists.ts';

export interface ShareResult {
  /** How many threads, episodes and records the person was added to. */
  threads: number;
  episodes: number;
  records: number;
}

type Deps = Pick<WriteDeps, 'systemStore' | 'ids'>;

/**
 * Someone joined: company knowledge written before they did (the founder's
 * interview) becomes visible to them, as it is to everyone who was there.
 *
 * Audiences only ever gain this person. A record does only when they can now see
 * every one of its sources, so a record that also quotes a private meeting stays
 * with that meeting's people. Running it again changes nothing.
 */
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
      // Read after the episodes changed, so each source carries its new audience.
      await shareRecords(tx, withPerson, thread.id, personId, result);
    }
    return result;
  });
}

type WithPerson = (audienceSetId: string) => Promise<string | null>;

/** The thread and its episodes, widened to the person. */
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
    if (episodeSet !== null) {
      await tx.setEpisodeAudience(episode.id, episodeSet);
      result.episodes += 1;
    }
  }
}

/** Its records, widened only when the person now sees every one of their sources. */
async function shareRecords(
  tx: SystemTx,
  withPerson: WithPerson,
  threadId: string,
  personId: string,
  result: ShareResult,
): Promise<void> {
  for (const { record, sources } of await tx.listRecordsSourcedFromThread(threadId)) {
    if (record.retractedAt !== null) continue;
    const seesEverySource = await everyIncludes(tx, sources, personId);
    const recordSet = seesEverySource ? await withPerson(record.audienceSetId) : null;
    if (recordSet !== null) {
      await tx.setRecordAudience(record.id, recordSet);
      result.records += 1;
    }
  }
}

/** The set holding an audience plus the person, or null when they are already in it. */
function audiencesWith(tx: SystemTx, deps: Deps, personId: string): WithPerson {
  return async (audienceSetId: string): Promise<string | null> => {
    const members = await tx.listAudienceMembers(audienceSetId);
    if (members.includes(personId)) return null;
    const widened = uniqueSorted([...members, personId]);
    return tx.findOrCreateAudienceSet(deps.ids.uuid(), widened, await audienceHash(widened));
  };
}

async function everyIncludes(
  tx: SystemTx,
  sources: readonly { audienceSetId: string }[],
  personId: string,
): Promise<boolean> {
  for (const source of sources) {
    if (!(await tx.listAudienceMembers(source.audienceSetId)).includes(personId)) return false;
  }
  return true;
}
