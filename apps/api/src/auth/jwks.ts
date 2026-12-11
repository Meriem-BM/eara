import type { HonoJsonWebKey } from 'hono/utils/jwt/jws';
import { z } from 'zod';

/** Returns the provider's signing keys, refreshed when `kid` is unknown or the cache is old. */
export type KeySource = (kid: string | undefined) => Promise<HonoJsonWebKey[]>;

const MAX_AGE_MS = 10 * 60_000;
// A token with an unknown kid triggers a refetch (the provider rotated its keys), but
// at most this often, so forged kids can't turn every request into a fetch.
const MIN_REFETCH_MS = 30_000;
const FETCH_TIMEOUT_MS = 5_000;

const Jwks = z.object({
  keys: z.array(z.looseObject({ kty: z.string(), kid: z.string().optional() })),
});

/** Loads the JWKS document at `url`. A failure here is the provider's, so it isn't a 401. */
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
  let loading: Promise<void> | null = null;

  const refresh = () => {
    loading ??= load()
      .then((loaded) => {
        keys = loaded;
        loadedAt = now();
      })
      .finally(() => {
        loading = null;
      });
    return loading;
  };

  return async (kid) => {
    const age = now() - loadedAt;
    const known = keys.some((key) => key.kid === kid);
    if (age > MAX_AGE_MS || (!known && age > MIN_REFETCH_MS)) await refresh();
    return keys;
  };
}
