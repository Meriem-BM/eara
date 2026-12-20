import { outcomeOf } from '@agent/loop/answer/outcome.ts';
import type { Finish } from '@agent/loop/machine.ts';
import { describe, expect, it } from 'vitest';

const reply = (abstained: boolean) => ({ answer: 'x', abstained, citations: [], rejected: 0 });

describe('how a run ended', () => {
  it('names the outcome from the finish and the checked reply', () => {
    expect(outcomeOf({ kind: 'out_of_budget' }, reply(true))).toBe('budget_exhausted');
    expect(outcomeOf({ kind: 'no_reply' }, null)).toBe('no_reply');
    const answer: Finish = {
      kind: 'answer',
      input: { answer: '', abstained: true, citations: [] },
    };
    expect(outcomeOf(answer, reply(true))).toBe('insufficient_evidence');
    expect(outcomeOf({ kind: 'reply', text: 'Hi' }, reply(false))).toBe('answered');
  });
});
