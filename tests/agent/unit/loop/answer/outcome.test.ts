import { outcomeOf } from '@agent/loop/answer/outcome.ts';
import type { Finish } from '@agent/loop/machine.ts';
import { describe, expect, it } from 'vitest';

const reply = (abstained: boolean) => ({
  answer: 'x',
  abstained,
  citations: [],
  rejected: 0,
  claims: [],
});

describe('how a run ended', () => {
  it('names the outcome from the finish and the checked reply', () => {
    expect(outcomeOf({ kind: 'out_of_budget' }, reply(true))).toBe('budget_exhausted');
    expect(outcomeOf({ kind: 'no_reply' }, null)).toBe('no_reply');
    const answer: Finish = {
      kind: 'answer',
      input: { answer: '', abstained: true, citations: [] },
      callId: 'c1',
    };
    expect(outcomeOf(answer, reply(true))).toBe('insufficient_evidence');
    expect(outcomeOf({ kind: 'reply', text: 'Hi' }, reply(false))).toBe('answered');
    const clarify: Finish = { kind: 'clarify', question: 'Which launch?', callId: 'c2' };
    expect(outcomeOf(clarify, reply(false))).toBe('needs_clarification');
  });

  it('an answer with a part blocked or a claim unsupported is partial', () => {
    const answer: Finish = {
      kind: 'answer',
      input: { answer: 'x', abstained: false, citations: [] },
      callId: 'c1',
    };
    const owner = { id: 'owner', text: 'who owns it' };
    const none = { unaccounted: [], blocked: [], unsupported: [] };
    expect(outcomeOf(answer, reply(false), none)).toBe('answered');
    expect(
      outcomeOf(answer, reply(false), { ...none, blocked: [{ part: owner, note: null }] }),
    ).toBe('partial');
    expect(outcomeOf(answer, reply(false), { ...none, unsupported: ['Omar owns it.'] })).toBe(
      'partial',
    );
    expect(outcomeOf(answer, reply(true), { ...none, unaccounted: [owner] })).toBe(
      'insufficient_evidence',
    );
  });
});
