import { audienceHash, intersectAudiences } from '@memory/common/audience.ts';
import { sha256Hex } from '@memory/common/hash.ts';
import { describe, expect, it } from 'vitest';

describe('sha256Hex', () => {
  it('matches the standard test vector', async () => {
    expect(await sha256Hex('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });
});

describe('audienceHash', () => {
  it('ignores order and repeats, so the same people always share one set', async () => {
    expect(await audienceHash(['b', 'a', 'b'])).toBe(await audienceHash(['a', 'b']));
  });

  it('differs when the people differ', async () => {
    expect(await audienceHash(['a', 'b'])).not.toBe(await audienceHash(['a', 'b', 'c']));
  });
});

describe('intersectAudiences', () => {
  it('keeps only people who could see every source', () => {
    expect(
      intersectAudiences([
        ['sara', 'lina', 'omar'],
        ['omar', 'lina'],
        ['lina', 'sara', 'omar'],
      ]),
    ).toEqual(['lina', 'omar']);
  });

  it('narrows a shared record to the private source audience', () => {
    expect(intersectAudiences([['sara', 'lina'], ['sara']])).toEqual(['sara']);
  });

  it('returns nobody for no audiences or disjoint audiences', () => {
    expect([intersectAudiences([]), intersectAudiences([['sara'], ['lina']])]).toEqual([[], []]);
  });
});
