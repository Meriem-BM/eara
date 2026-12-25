import { cachedKeys } from '@api/auth/jwks.ts';
import { describe, expect, it } from 'vitest';

function provider() {
  let clock = 0;
  let generation = 0;
  let down = false;
  const loads: number[] = [];
  const keys = cachedKeys(
    async () => {
      loads.push(clock);
      if (down) throw new Error('connect ETIMEDOUT');
      generation += 1;
      return [{ kty: 'EC', kid: `key-${generation}` }];
    },
    () => clock,
  );
  return {
    keys,
    loads,
    advance: (ms: number) => (clock += ms),
    goDown: () => (down = true),
  };
}

describe('cachedKeys', () => {
  it('fetches once and serves known keys from the cache', async () => {
    const { keys, loads, advance } = provider();
    expect(await keys('key-1')).toEqual([{ kty: 'EC', kid: 'key-1' }]);
    advance(60_000);
    await keys('key-1');
    expect(loads).toEqual([0]);
  });

  it('refetches for an unknown kid after a rotation, but not more than every 30s', async () => {
    const { keys, loads, advance } = provider();
    await keys('key-1');
    advance(10_000);
    await keys('forged');
    expect(loads).toEqual([0]);
    advance(25_000);
    expect(await keys('key-2')).toEqual([{ kty: 'EC', kid: 'key-2' }]);
    expect(loads).toEqual([0, 35_000]);
  });

  it('refreshes keys older than 10 minutes', async () => {
    const { keys, loads, advance } = provider();
    await keys('key-1');
    advance(10 * 60_000 + 1);
    await keys('key-1');
    expect(loads).toEqual([0, 600_001]);
  });

  it('shares one fetch between concurrent requests', async () => {
    const { keys, loads } = provider();
    await Promise.all([keys('key-1'), keys('key-1'), keys('key-1')]);
    expect(loads).toEqual([0]);
  });

  it('keeps serving the keys it has while the provider is down, asking every 30s', async () => {
    const { keys, loads, advance, goDown } = provider();
    await keys('key-1');
    goDown();
    advance(11 * 60_000);
    expect(await keys('key-1')).toEqual([{ kty: 'EC', kid: 'key-1' }]);
    expect(await keys('key-1')).toEqual([{ kty: 'EC', kid: 'key-1' }]);
    expect(loads).toHaveLength(2);
    advance(31_000);
    await keys('key-1');
    expect(loads).toHaveLength(3);
  });

  it('says sign-in is unavailable when it is down and the key is not one it has', async () => {
    const { keys, loads, goDown } = provider();
    goDown();
    await expect(keys('key-1')).rejects.toMatchObject({ code: 'unavailable' });
    await expect(keys('key-1')).rejects.toMatchObject({ code: 'unavailable' });
    expect(loads).toHaveLength(1);
  });
});
