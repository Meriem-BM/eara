import type { HonoJsonWebKey } from 'hono/utils/jwt/jws';
import { z } from 'zod';

/** The provider's signing keys, including the one named `kid` if it has it. */
export type KeySource = (kid: string | undefined) => Promise<HonoJsonWebKey[]>;

const FETCH_TIMEOUT_MS = 5_000;
const MAX_AGE_MS = 10 * 60_000;
// An unknown kid means the provider rotated its keys, or a forged token: refetch, but
// not so often that forgeries turn every request into a fetch.
const MIN_REFETCH_MS = 30_000;

const Jwks = z.object({
  keys: z.array(z.looseObject({ kty: z.string(), kid: z.string().optional() })),
});

/** Loads the keys published at `url`. A failure here is the provider's, so it isn't a 401. */
export function fetchJwks(url: string): () => Promise<HonoJsonWebKey[]> {
  return async () => {
    const response = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    if (!response.ok) throw new Error(`JWKS fetch failed with status ${response.status}`);
    return Jwks.parse(await response.json()).keys as HonoJsonWebKey[];
  };
}

export function cachedKeys(
  load: () => Promise<HonoJsonWebKey[]>,
  now: () => number = Date.now,
): KeySource {
  let keys: HonoJsonWebKey[] = [];
  let loadedAt = Number.NEGATIVE_INFINITY;
  let refreshing: Promise<void> | null = null;

  const needsRefresh = (kid: string | undefined) => {
    const age = now() - loadedAt;
    const known = keys.some((key) => key.kid === kid);
    return age > (known ? MAX_AGE_MS : MIN_REFETCH_MS);
  };

  const refresh = async () => {
    keys = await load();
    loadedAt = now();
  };

  return async (kid) => {
    if (needsRefresh(kid)) {
      // Requests that arrive meanwhile wait for the same fetch.
      refreshing ??= refresh().finally(() => {
        refreshing = null;
      });
      await refreshing;
    }
    return keys;
  };
}
