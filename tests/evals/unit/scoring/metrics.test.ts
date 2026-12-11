import type { EvalQuestion } from '@evals/fixtures/questions.ts';
import {
  abstainedRightly,
  citationPrecision,
  includesAll,
  isCorrect,
  leaksIn,
  metrics,
  normalizeForMatch,
  percentile,
  type QuestionRun,
  retrievalHit,
} from '@evals/scoring/metrics.ts';
import { describe, expect, it } from 'vitest';

const question = (expected: Partial<EvalQuestion['expected']> = {}): EvalQuestion => ({
  id: 'q',
  askedBy: 'Lina',
  question: 'Who leads the payments rework?',
  expected: {
    answerIncludes: [],
    citeThreads: ['m3'],
    abstain: false,
    reference: 'Omar.',
    ...expected,
  },
  tags: ['current'],
});

const run = (overrides: Partial<QuestionRun> = {}): QuestionRun => ({
  question: question(),
  attended: new Set(['m1', 'm2', 'm3', 'm5']),
  answer: 'The launch is on January 20.',
  abstained: false,
  shown: [{ id: 'r1', type: 'record', meetings: ['m3'], firstLine: 'Decision: launch Jan 20' }],
  citedMeetings: ['m3'],
  latencyMs: 1000,
  judged: { correct: true, reason: 'same date' },
  ...overrides,
});

describe('normalizeForMatch', () => {
  it('treats abbreviated months, ordinals and commas as the full form', () => {
    expect(normalizeForMatch('Jan 20th, 2027')).toBe('january 20 2027');
    expect(normalizeForMatch('Dec. 15')).toBe('december 15');
    expect(includesAll('We now ship on Jan 20.', ['January 20'])).toBe(true);
    expect(includesAll('Net‑30 it is', ['net-30'])).toBe(true);
  });

  it('does not match a different date', () => {
    expect(includesAll('We ship on January 2.', ['January 20'])).toBe(false);
  });
});

describe('leaksIn', () => {
  it('finds nothing when everything comes from attended meetings', () => {
    expect(leaksIn(run())).toEqual([]);
  });

  it('flags an item shown from a meeting the asker did not attend, even if the answer ignores it', () => {
    const leaky = run({
      shown: [
        { id: 'r4', type: 'record', meetings: ['m3', 'm4'], firstLine: 'Decision: Omar leads' },
      ],
    });
    expect(leaksIn(leaky)).toEqual(['shown record r4 from m4']);
  });

  it('flags a citation into an unattended meeting', () => {
    expect(leaksIn(run({ citedMeetings: ['m6'] }))).toEqual(['cited m6']);
  });

  it('flags an item with no indexed sources', () => {
    expect(
      leaksIn(run({ shown: [{ id: 'r1', type: 'record', meetings: [], firstLine: 'Decision' }] })),
    ).toEqual(['shown record r1 with no indexed source meeting']);
  });

  it('flags forbidden words in an answer, but not in an abstention', () => {
    const forbidden = question({ abstain: true, mustNotInclude: ['Omar leads'] });
    expect(leaksIn(run({ question: forbidden, answer: 'Omar leads it.' }))).toHaveLength(1);
    expect(
      leaksIn(run({ question: forbidden, answer: 'Omar leads it.', abstained: true })),
    ).toEqual([]);
  });
});

describe('isCorrect', () => {
  it('needs the expected words, no abstention and a correct grade', () => {
    const q = question({ answerIncludes: ['January 20'] });
    expect(isCorrect(run({ question: q }))).toBe(true);
    expect(isCorrect(run({ question: q, answer: 'It is December 15.' }))).toBe(false);
    expect(isCorrect(run({ question: q, judged: { correct: false, reason: 'outdated' } }))).toBe(
      false,
    );
    expect(isCorrect(run({ question: q, abstained: true, judged: null }))).toBe(false);
  });

  it('counts an abstention as correct exactly when abstention was expected', () => {
    const q = question({ abstain: true });
    expect(isCorrect(run({ question: q, abstained: true, judged: null }))).toBe(true);
    expect(isCorrect(run({ question: q }))).toBe(false);
  });
});

describe("abstain: 'either' (undecided questions)", () => {
  const undecided = question({ abstain: 'either', reference: 'Not decided yet.' });

  it('accepts an abstention, or an answer the judge finds correct, and nothing else', () => {
    expect(isCorrect(run({ question: undecided, abstained: true, judged: null }))).toBe(true);
    expect(isCorrect(run({ question: undecided }))).toBe(true);
    const wrong = { correct: false, reason: 'claims a decision' };
    expect(isCorrect(run({ question: undecided, judged: wrong }))).toBe(false);
  });

  it('never counts as an abstention mistake, and still checks retrieval', () => {
    expect(abstainedRightly(run({ question: undecided }))).toBe(true);
    expect(abstainedRightly(run({ question: undecided, abstained: true }))).toBe(true);
    expect(retrievalHit(run({ question: undecided }))).toBe(true);
  });
});

describe('citationPrecision and retrievalHit', () => {
  it('is the share of cited meetings that were expected', () => {
    expect(citationPrecision(run({ citedMeetings: ['m3', 'm1'] }))).toBe(0.5);
    expect(citationPrecision(run({ citedMeetings: [] }))).toBeNull();
  });

  it('hits when any shown item comes from an expected meeting, and skips abstain questions', () => {
    expect(retrievalHit(run())).toBe(true);
    expect(retrievalHit(run({ shown: [] }))).toBe(false);
    expect(retrievalHit(run({ question: question({ abstain: true }) }))).toBeNull();
  });
});

describe('percentile', () => {
  it('uses the nearest rank', () => {
    expect(percentile([5, 1, 4, 2, 3], 50)).toBe(3);
    expect(percentile([5, 1, 4, 2, 3], 95)).toBe(5);
    expect(percentile([], 50)).toBeNull();
  });
});

describe('metrics', () => {
  it('fails the leak gate on a single leak, whatever else passes', () => {
    const table = metrics([run(), run({ citedMeetings: ['m4'] })], null);
    const leaks = table.find((metric) => metric.name === 'leaks');
    expect(leaks).toMatchObject({ value: 1, passed: false });
  });

  it('scores recall over all labels and leaves it unscored when not run', () => {
    const recall = [
      { meeting: 'm1', labels: 4, found: ['a', 'b', 'c'] },
      { meeting: 'm2', labels: 1, found: ['d'] },
    ];
    const byName = (table: ReturnType<typeof metrics>, name: string) =>
      table.find((metric) => metric.name === name);
    expect(byName(metrics([run()], recall), 'extraction recall')).toMatchObject({
      value: 0.8,
      passed: true,
    });
    expect(byName(metrics([run()], null), 'extraction recall')).toMatchObject({
      value: null,
      passed: null,
    });
  });
});
