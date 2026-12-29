import {
  EaraError,
  type MemoryRecord,
  type Person,
  type RecordWithSources,
  type Scope,
  type Thread,
} from '@eara/core';
import type { SystemTx } from '@eara/core/system-store';
import type { EditDeps } from '../../deps.ts';
import { assertAllowed, recordRefusal, seesNewerVersion } from '../permission.ts';
import type { Chosen } from '../types/erasure.ts';
import { isWhole } from './conversation.ts';
import { isPrivate } from './erasure.ts';
import { messagesWith } from './masking.ts';

/** The records the asker asked about, as far as they can see them. */
interface Seen {
  asked: MemoryRecord[];
  /** Every version of those, oldest first. */
  versions: MemoryRecord[];
}

export async function conversationOf(
  deps: EditDeps,
  scope: Scope,
  itemId: string,
): Promise<Thread> {
  const thread = await deps.scopedStore.withScope(scope, async (tx) => {
    const [source] = await tx.listRecordSources([itemId]);
    const episode = source?.episode ?? (await tx.getEpisodes([itemId]))[0];
    return episode === undefined ? null : tx.findVisibleThread(episode.threadId);
  });
  if (thread === null) throw new EaraError('not_found', 'conversation not found');
  if (!isWhole(thread.channel)) {
    throw new EaraError(
      'invalid_input',
      'A chat goes on, so it is not forgotten whole: forget the memories or messages they mean.',
    );
  }
  return thread;
}

export function seenVersions(
  deps: EditDeps,
  scope: Scope,
  recordIds: readonly string[],
): Promise<Seen> {
  return deps.scopedStore.withScope(scope, async (tx) => {
    const asked = await tx.getRecords(recordIds, null);
    if (asked.length < new Set(recordIds).size) {
      throw new EaraError('not_found', 'record not found');
    }
    const chainIds = [...new Set(asked.map(({ chainId }) => chainId))];
    return { asked, versions: await tx.listChainVersions(chainIds, null) };
  });
}

/** Whether the asker can see a newer version of any of these by now. */
export async function isOutdated(
  tx: SystemTx,
  asker: Person,
  { versions }: Seen,
): Promise<boolean> {
  const newest = new Map(versions.map((version) => [version.chainId, version]));
  for (const version of newest.values()) {
    if (await seesNewerVersion(tx, asker.id, version)) return true;
  }
  return false;
}

/** Finds what the asker may forget. Refuses if they asked for a record they may not change. */
export async function choose(
  tx: SystemTx,
  asker: Person,
  seen: Seen,
  words: readonly string[],
): Promise<Chosen> {
  const asked = new Set(seen.asked.map(({ id }) => id));
  const recordIds = seen.versions.map(({ id }) => id);
  const records: RecordWithSources[] = [];
  for (const found of await tx.listRecordsWithSources({ recordIds })) {
    const refusal = await recordRefusal(tx, asker, found);
    // Another version may belong to someone else. That one stays, and it isn't an error.
    if (asked.has(found.record.id)) assertAllowed(refusal);
    if (refusal === null) records.push(found);
  }

  const waiting = (await tx.listWaiting(asker.id))
    .filter(isPrivate)
    .filter(({ payload }) => words.some((said) => payload.message.text.includes(said)));

  const own = await tx.listIdsOf(asker.id);
  const messages: Chosen['messages'] = [];
  for (const said of words) {
    for (const episode of await tx.findEpisodesOnlySeenBy(asker.id, said)) {
      const spans = messagesWith(episode, own, said);
      if (spans.length > 0) messages.push({ episode, spans });
    }
  }
  return { records, waiting, messages };
}

export function assertFound({ records, waiting, messages }: Chosen): void {
  if (records.length + waiting.length + messages.length === 0) {
    throw new EaraError('not_found', 'No message of theirs holds those words.');
  }
}
