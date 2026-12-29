import { nameKey, type Thread } from '@eara/core';
import type { SystemTx } from '@eara/core/system-store';
import { uniqueSorted } from '../../utils/lists.ts';
import type { Batch } from '../types/batch.ts';
import type { Viewing } from '../types/viewing.ts';

/** Finds who can see a batch. Returns null when someone in it isn't known yet. */
export async function viewersOf(
  tx: SystemTx,
  { batch, thread, broughtBy }: Viewing,
  personIdFor: (key: string) => string | undefined,
): Promise<string[] | null> {
  // Someone who spoke in a meeting was there, even if the list of attendees left them out.
  const keys =
    batch.audience === 'everyone'
      ? batch.participants.map(({ name }) => nameKey(name))
      : batch.audience;
  const present = keys.map(personIdFor).filter((id) => id !== undefined);
  if (present.length < keys.length) return null;

  const earlier = batch.keepEarlierAudience && thread !== null;
  return uniqueSorted([
    ...present,
    ...(broughtBy === null ? [] : [broughtBy]),
    ...(batch.sharedWithCompany ? await tx.listMemberIds() : []),
    ...(earlier ? await viewersBefore(tx, thread, batch) : []),
  ]);
}

/** Who could see the thread before this batch. For a late batch, that is when it was received. */
const viewersBefore = (tx: SystemTx, thread: Thread, { lateFrom }: Batch): Promise<string[]> =>
  lateFrom === null
    ? tx.listAudienceMembers(thread.audienceSetId)
    : tx.listThreadViewersAt(thread.id, lateFrom);
