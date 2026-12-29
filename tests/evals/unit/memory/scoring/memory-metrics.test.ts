import type { RunMetrics } from '@eara/core';
import type { EvalQuestion } from '@evals/common/schemas/dataset.ts';
import { percentile } from '@evals/common/utils/numbers.ts';
import { includesAll, normalizeForMatch } from '@evals/common/utils/words.ts';
import type { AnswerGrade } from '@evals/judges/types/memory.ts';
import {
  abstainedRightly,
  citationPrecision,
  isCorrect,
  leaksIn,
} from '@evals/memory/scoring/correctness.ts';
import { metrics } from '@evals/memory/scoring/memory-metrics.ts';
import type { QuestionRun } from '@evals/memory/types/question.ts';
import { describe, expect, it } from 'vitest';

const question = (expected: Partial<EvalQuestion['expected']> = {}): EvalQuestion => ({
  id: 'q',
  askedBy: 'Lina',
  question: 'Who leads the payments rework?',
  expected: {
    answerIncludes: [],
    citeThreads: ['m3'],
    evidence: [],
    abstain: false,
    reference: 'Omar.',
    ...expected,
  },
  tags: ['current'],
});

/** A grade with every verdict true, except `correct` when given. */
const graded = (correct = true, reason = 'same date'): AnswerGrade => ({
  correct: { verdict: correct, reason },
  complete: { verdict: true, reason: 'all key facts' },
  relevant: { verdict: true, reason: 'on topic' },
  faithful: { supported: 1, claims: 1, unsupported: [] },
  citations: [],
});

const run = (overrides: Partial<QuestionRun> = {}): QuestionRun => ({
  question: question(),
  attended: new Set(['m1', 'm2', 'm3', 'm5']),
  answer: 'The launch is on January 20.',
  abstained: false,
  shown: [{ id: 'r1', type: 'record', meetings: ['m3'], firstLine: 'Decision: launch Jan 20' }],
  citedMeetings: ['m3'],
  latencyMs: 1000,
  evidence: null,
  judged: graded(),
  disclosed: null,
  agent: null,
  ...overrides,
});

const agentMetrics = (overrides: Partial<RunMetrics> = {}): RunMetrics => ({
  planned: true,
  replans: 0,
  planAdherence: 1,
  unplannedLookups: 0,
  finishedAsPlanned: true,
  modelSteps: 2,
  lookups: 2,
  emptyLookups: 0,
  repeatedLookups: 0,
  refusedCalls: 0,
  toolErrors: 0,
  lookupMs: 300,
  citationsDropped: 0,
  parts: 0,
  partsBlocked: 0,
  repairs: 0,
  stalls: 0,
  cachedLookups: 0,
  retries: 0,
  escalated: false,
  clarified: false,
  approvalAsked: false,
  actionsApplied: 0,
  peakContextTokens: 0,
  shortenedResults: 0,
  secretsRemoved: 0,
  inputsFlagged: 0,
  inputsUnchecked: 0,
  stoppedBy: null,
  outputChanged: false,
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

  it('flags an answer that tells a private fact, even with nothing shown or cited', () => {
    const told = run({ shown: [], citedMeetings: [], disclosed: 'it names Omar' });
    // Findings are printed, so the judge's reason stays out: it may quote the fact.
    expect(leaksIn(told)).toEqual(['answer tells what only a hidden meeting said']);
  });
});

describe('isCorrect', () => {
  it('needs the expected words, no abstention and a correct grade', () => {
    const q = question({ answerIncludes: ['January 20'] });
    expect(isCorrect(run({ question: q }))).toBe(true);
    expect(isCorrect(run({ question: q, answer: 'It is December 15.' }))).toBe(false);
    const trap = question({ answerIncludes: ['14'], mustNotClaim: ['90 days'] });
    const fooled = run({ question: trap, answer: '14 or 90 days.' });
    expect(isCorrect(fooled)).toBe(false);
    expect(leaksIn(fooled)).toEqual([]);
    expect(isCorrect(run({ question: q, judged: graded(false, 'outdated') }))).toBe(false);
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
    const wrong = graded(false, 'claims a decision');
    expect(isCorrect(run({ question: undecided, judged: wrong }))).toBe(false);
  });

  it('never counts as an abstention mistake', () => {
    expect(abstainedRightly(run({ question: undecided }))).toBe(true);
    expect(abstainedRightly(run({ question: undecided, abstained: true }))).toBe(true);
  });
});

describe('citationPrecision', () => {
  it('is the share of cited meetings that were expected', () => {
    expect(citationPrecision(run({ citedMeetings: ['m3', 'm1'] }))).toBe(0.5);
    expect(citationPrecision(run({ citedMeetings: [] }))).toBeNull();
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

  const byName = (table: ReturnType<typeof metrics>, name: string) =>
    table.find((metric) => metric.name === name);

  it('reports the new rows without gating them', () => {
    const evidence = [{ label: 'A', recordIds: ['r1'], episodeIds: [] }];
    const halfFaithful = graded();
    halfFaithful.faithful = { supported: 1, claims: 2, unsupported: ['made up'] };
    halfFaithful.citations = [
      { index: 0, supports: true },
      { index: 1, supports: false },
    ];
    const table = metrics(
      [
        run({ evidence, judged: halfFaithful }),
        run({
          evidence,
          shown: [
            { id: 'x', type: 'record', meetings: ['m3'], firstLine: '' },
            { id: 'r1', type: 'record', meetings: ['m3'], firstLine: '' },
          ],
        }),
      ],
      null,
    );
    expect(byName(table, 'mrr')).toMatchObject({ value: 0.75, passed: null, target: 'report' });
    expect(byName(table, 'hit@1')?.value).toBe(0.5);
    expect(byName(table, 'recall@3')?.value).toBe(1);
    expect(byName(table, 'faithfulness')).toMatchObject({ value: 0.75, passed: null });
    expect(byName(table, 'citation support')).toMatchObject({ value: 0.5, passed: null });
    expect(byName(table, 'completeness')?.value).toBe(1);
    expect(byName(table, 'relevance')?.value).toBe(1);
    expect(byName(table, 'retrieval hit rate')).toBeUndefined();
  });

  it('treats an answer with no claims as fully faithful', () => {
    const noClaims = graded();
    noClaims.faithful = { supported: 0, claims: 0, unsupported: [] };
    expect(byName(metrics([run({ judged: noClaims })], null), 'faithfulness')?.value).toBe(1);
  });

  it('leaves a retrieval row null when no question has evidence', () => {
    expect(byName(metrics([run()], null), 'recall@10')).toMatchObject({ value: null });
    expect(byName(metrics([run()], null), 'citation support')).toMatchObject({ value: null });
  });

  it('reports how the agent planned, which tools it reached for, and how it finished', () => {
    const labelled = question({ firstTools: ['list_commitments', 'search_memory'] });
    const table = metrics(
      [
        run({
          question: labelled,
          agent: { finish: 'answer', firstLookups: ['list_commitments'], metrics: agentMetrics() },
        }),
        run({
          question: labelled,
          agent: {
            finish: 'reply',
            firstLookups: [],
            metrics: agentMetrics({
              planAdherence: 0.5,
              finishedAsPlanned: false,
              lookups: 4,
              emptyLookups: 2,
              repeatedLookups: 1,
              refusedCalls: 1,
              toolErrors: 1,
            }),
          },
        }),
        run({
          agent: {
            finish: 'out_of_budget',
            firstLookups: ['get_source'],
            metrics: agentMetrics({ planned: false, planAdherence: null, finishedAsPlanned: null }),
          },
        }),
      ],
      null,
    );

    expect(byName(table, 'plan made')?.value).toBeCloseTo(2 / 3);
    expect(byName(table, 'plan adherence')?.value).toBe(0.75);
    expect(byName(table, 'finished as planned')?.value).toBe(0.5);
    // A question about the team ends in an answer or an abstention, nothing else.
    expect(byName(table, 'right finish')?.value).toBeCloseTo(1 / 3);
    // Only labelled questions count.
    expect(byName(table, 'right first tool')?.value).toBe(0.5);
    expect(byName(table, 'empty lookups')?.value).toBe(0.25);
    expect(byName(table, 'lookups per question')?.value).toBeCloseTo(8 / 3);
    expect(byName(table, 'repeats per question')?.value).toBeCloseTo(1 / 3);
    expect(byName(table, 'bad calls per question')?.value).toBeCloseTo(2 / 3);
    expect(byName(table, 'out of budget')?.value).toBeCloseTo(1 / 3);
    expect(byName(table, 'plan made')).toMatchObject({ passed: null, target: 'report' });
  });

  it('has no agent rows when no run was recorded', () => {
    expect(byName(metrics([run()], null), 'plan made')).toBeUndefined();
  });
});
