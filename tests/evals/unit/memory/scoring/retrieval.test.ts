import { retrievalScores } from '@evals/memory/scoring/retrieval.ts';
import type { Evidence } from '@evals/memory/types/question.ts';
import { describe, expect, it } from 'vitest';

const record = (id: string) => ({ id, type: 'record' });
const episode = (id: string) => ({ id, type: 'episode' });

// r1 is noise. r2 and r3 hold labels A and B. e9 is where label C came from. D was never stored.
const shown = [record('r1'), record('r2'), record('r3'), episode('e9')];
const evidence: Evidence[] = [
  { label: 'A', recordIds: ['r2'], episodeIds: ['e1'] },
  { label: 'B', recordIds: ['r3'], episodeIds: ['e2'] },
  { label: 'C', recordIds: ['r7'], episodeIds: ['e9'] },
  { label: 'D', recordIds: [], episodeIds: [] },
];

describe('retrievalScores', () => {
  it('scores hit, recall, precision, reciprocal rank and evidence in context', () => {
    const scores = retrievalScores(shown, evidence);
    expect(scores?.hit).toEqual({ 1: 0, 3: 1, 5: 1, 10: 1 });
    expect(scores?.recall[1]).toBe(0);
    expect(scores?.recall[3]).toBeCloseTo(2 / 4);
    expect(scores?.precision[1]).toBe(0);
    expect(scores?.precision[3]).toBeCloseTo(2 / 3);
    // Only three records were shown, so the first 10 are those three.
    expect(scores?.precision[10]).toBeCloseTo(2 / 3);
    expect(scores?.reciprocalRank).toBeCloseTo(1 / 2);
    // A and B by record, C by its source episode. D was never extracted.
    expect(scores?.inContext).toBeCloseTo(3 / 4);
  });

  it('counts a label stored as two records once', () => {
    const scores = retrievalScores(
      [record('r1'), record('r2')],
      [{ label: 'A', recordIds: ['r1', 'r2'], episodeIds: [] }],
    );
    expect(scores?.recall[3]).toBe(1);
    expect(scores?.precision[3]).toBe(1);
  });

  it('is all zeros when nothing was shown', () => {
    const scores = retrievalScores([], evidence);
    expect(scores).toEqual({
      hit: { 1: 0, 3: 0, 5: 0, 10: 0 },
      recall: { 1: 0, 3: 0, 5: 0, 10: 0 },
      precision: { 1: 0, 3: 0, 5: 0, 10: 0 },
      reciprocalRank: 0,
      inContext: 0,
    });
  });

  it('is null without evidence', () => {
    expect(retrievalScores(shown, [])).toBeNull();
  });
});
