import { createHash, timingSafeEqual } from 'node:crypto';

/** Compares a shared secret in constant time; hashing first makes the lengths equal. */
export function secretMatches(given: string | undefined, expected: string): boolean {
  if (given === undefined) return false;
  const digest = (value: string) => createHash('sha256').update(value).digest();
  return timingSafeEqual(digest(given), digest(expected));
}
