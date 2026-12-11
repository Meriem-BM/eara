import { cachedKeys } from '@api/auth/jwks.ts';
import { describe, expect, it } from 'vitest';

function provider() {
  let clock = 0;
  let generation = 0;
  const loads: number[] = [];
  const keys = cachedKeys(
    async () => {
      generation += 1;
      loads.push(clock);
      return [{ kty: 'EC', kid: `key-${generation}` }];
    },
    () => clock,
  );
  return { keys, loads, advance: (ms: number) => (clock += ms) };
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
});
