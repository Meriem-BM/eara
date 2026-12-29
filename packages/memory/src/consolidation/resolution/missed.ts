import type { MemoryRecord } from '@eara/core';
import type { SystemTx } from '@eara/core/system-store';
import type { Resolution } from '../types/resolution.ts';
import { canBeFulfilled } from './decide.ts';

// A change made in a small meeting is announced to more people later. For those who weren't
// there, the old version is still the current one, so the announcement has to change it for them.

/** What a repeat changes for the people who missed the first time, or null when nothing. */
export async function changeForThoseWhoMissed(
  tx: SystemTx,
  repeated: MemoryRecord,
  { saidAt, memberIds }: { saidAt: Date; memberIds: readonly string[] },
): Promise<Resolution | null> {
  const promise = await tx.findFulfilledBy(repeated.id);
  if (promise !== null) {
    const stillOpen = await staleVersionFor(tx, promise, memberIds, canBeFulfilled);
    return stillOpen === null ? null : { kind: 'fulfills', target: stillOpen };
  }
  // Repeating a kept promise doesn't open it again.
  if (repeated.commitmentState === 'done' || repeated.saidAt > saidAt) return null;

  const isOlder = ({ id }: MemoryRecord) => id !== repeated.id;
  const old = await staleVersionFor(tx, repeated, memberIds, isOlder);
  return old === null
    ? null
    : { kind: 'supersedes', target: repeated, alsoReplace: [], replacedBy: [] };
}

/** The newest version that one of them still sees as current, when it is out of date. */
async function staleVersionFor(
  tx: SystemTx,
  { chainId }: MemoryRecord,
  memberIds: readonly string[],
  isStale: (version: MemoryRecord) => boolean,
): Promise<MemoryRecord | null> {
  const versions = await tx.listLiveVersions(chainId);
  let others = memberIds;
  for (const version of versions.toReversed()) {
    const viewers = new Set(await tx.listAudienceMembers(version.audienceSetId));
    if (isStale(version) && others.some((id) => viewers.has(id))) return version;
    others = others.filter((id) => !viewers.has(id));
  }
  return null;
}
