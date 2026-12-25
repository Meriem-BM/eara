import { logError } from '@eara/config';
import { EaraError } from '@eara/core';
import type { HonoJsonWebKey } from 'hono/utils/jwt/jws';
import { z } from 'zod';

/** The provider's signing keys, including the one named `kid` if it has it. */
export type KeySource = (kid: string | undefined) => Promise<HonoJsonWebKey[]>;

const FETCH_TIMEOUT_MS = 5_000;
const MAX_AGE_MS = 10 * 60_000;
/**
 * An unknown kid means the provider rotated its keys, or a forged token: refetch, but
 * not so often that forgeries, or an outage, turn every request into a fetch.
 */
const MIN_REFETCH_MS = 30_000;

const Jwks = z.object({
  keys: z.array(z.looseObject({ kty: z.string(), kid: z.string().optional() })),
});

/** Loads the keys published at `url`. */
export function fetchJwks(url: string): () => Promise<HonoJsonWebKey[]> {
  return async () => {
    const response = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    if (!response.ok) throw new Error(`JWKS fetch failed with status ${response.status}`);
    return Jwks.parse(await response.json()).keys as HonoJsonWebKey[];
  };
}

/**
 * The provider's keys, kept between requests. While the provider can't be reached, the
 * keys already here go on working, so an outage there doesn't sign everyone out.
 */
export function cachedKeys(
  load: () => Promise<HonoJsonWebKey[]>,
  now: () => number = Date.now,
): KeySource {
  let keys: HonoJsonWebKey[] = [];
  let loadedAt = Number.NEGATIVE_INFINITY;
  let triedAt = Number.NEGATIVE_INFINITY;
  let refreshing: Promise<void> | null = null;

  const has = (kid: string | undefined) => keys.some((key) => key.kid === kid);

  const isFresh = (kid: string | undefined) => has(kid) && now() - loadedAt <= MAX_AGE_MS;

  const refresh = async () => {
    triedAt = now();
    try {
      keys = await load();
      loadedAt = triedAt;
    } catch (error) {
      logError('sign-in keys not refreshed', {
        error: error instanceof Error ? error.name : 'unknown',
      });
    }
  };

  return async (kid) => {
    if (isFresh(kid)) return keys;

    if (refreshing === null && now() - triedAt > MIN_REFETCH_MS) {
      refreshing = refresh().finally(() => {
        refreshing = null;
      });
    }
    // Requests that arrive meanwhile wait for the same fetch.
    if (refreshing !== null) await refreshing;

    // Without fresh keys, nobody can say whether this one is real.
    const lastTryFailed = loadedAt !== triedAt;
    if (lastTryFailed && !has(kid)) {
      throw new EaraError('unavailable', "Sign-in can't be checked right now");
    }
    return keys;
  };
}
