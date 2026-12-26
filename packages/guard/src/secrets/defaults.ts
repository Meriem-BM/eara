import { jwts, namedSecrets, prefixedKeys, privateKeys, providerKeys } from './detectors/keys.ts';
import { cards, ibans } from './detectors/numbers.ts';
import { passwords, urlPasswords } from './detectors/passwords.ts';
import { createRedactor } from './redactor.ts';
import type { Detector } from './types.ts';

// When unsure, a detector removes: a false alarm costs a sentence, a miss leaks.

/** Most trusted first: an exact shape before a keyword and a guess. */
export const DEFAULT_DETECTORS: readonly Detector[] = [
  privateKeys,
  prefixedKeys,
  providerKeys,
  jwts,
  cards,
  ibans,
  urlPasswords,
  passwords,
  namedSecrets,
];

/** Secrets someone pasted, replaced by a marker naming their kind. */
export const redactSecrets = createRedactor(DEFAULT_DETECTORS);
