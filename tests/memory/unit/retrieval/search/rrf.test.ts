import { fuseRankings } from '@memory/retrieval/search/rrf.ts';
import { describe, expect, it } from 'vitest';

describe('fuseRankings', () => {
  it('ranks an id found by several lists above one ranked first by a single list', () => {
    expect(fuseRankings([['a', 'b', 'c'], ['c', 'b'], ['b']])).toEqual(['b', 'c', 'a']);
  });

  it('scores 1 / (k + rank) per list', () => {
    // a: 1/61; b: 1/62 + 1/61 (k = 60)
    expect(fuseRankings([['a', 'b'], ['b']])).toEqual(['b', 'a']);
    // With k = 0 rank 1 is worth 1 and rank 2 only 0.5, so a single first place wins.
    expect(
      fuseRankings(
        [
          ['a', 'x', 'y', 'b'],
          ['z', 'b'],
        ],
        0,
      )[0],
    ).toBe('a');
  });

  it('keeps first-seen order for ties, and handles empty lists', () => {
    expect(fuseRankings([['a'], ['b']])).toEqual(['a', 'b']);
    expect(fuseRankings([[], []])).toEqual([]);
  });
});
