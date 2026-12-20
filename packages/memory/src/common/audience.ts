import { sha256Hex } from '../utils/hash.ts';
import { uniqueSorted } from '../utils/lists.ts';

/** sha256 of the sorted, de-duplicated person ids. Same people → same hash → same set. */
export function audienceHash(personIds: readonly string[]): Promise<string> {
  return sha256Hex(uniqueSorted(personIds).join(','));
}

/**
 * A record may only be seen by people who could see ALL its sources.
 * Narrowing is the safe direction: a private source's quote never reaches someone
 * who wasn't there.
 */
export function intersectAudiences(audiences: readonly (readonly string[])[]): string[] {
  const [first, ...rest] = audiences;
  if (first === undefined) return [];
  return uniqueSorted(first.filter((id) => rest.every((audience) => audience.includes(id))));
}
