import { sha256Hex } from '../utils/hash.ts';
import { uniqueSorted } from '../utils/lists.ts';

/** The same people always give the same hash. */
export function audienceHash(personIds: readonly string[]): Promise<string> {
  return sha256Hex(uniqueSorted(personIds).join(','));
}

/**
 * Who can see a record: only the people who could see all its sources. This way nobody reads
 * a quote from a conversation they weren't in.
 */
export function intersectAudiences(audiences: readonly (readonly string[])[]): string[] {
  const [first, ...rest] = audiences;
  if (first === undefined) return [];
  return uniqueSorted(first.filter((id) => rest.every((audience) => audience.includes(id))));
}
