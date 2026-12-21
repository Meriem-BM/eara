import { createMachine } from '@eara/runtime';
import { describe, expect, it } from 'vitest';

type Finish =
  | { kind: 'done'; text: string }
  | { kind: 'gave_up' }
  | { kind: 'ask'; question: string };

const machine = createMachine<Finish, 'ok', 'question'>({
  outOfBudget: { kind: 'gave_up' },
  unavailable: () => ({ kind: 'gave_up' }),
  waitOf: (finish) =>
    finish.kind === 'ask'
      ? { reason: 'question', resumeAt: { phase: 'step', finishOnly: false } }
      : null,
});

describe('a machine built from an agent’s own rules', () => {
  it('ends with the agent’s own finish when the budget is spent', () => {
    const { state } = machine.next(
      { phase: 'intake' },
      { type: 'admitted', budget: { verdict: 'exhausted', reason: 'time' } },
    );
    expect(state).toEqual({ phase: 'finish', finish: { kind: 'gave_up' } });
  });

  it('waits only on the finishes its rules say wait', () => {
    const asking = {
      phase: 'finish' as const,
      finish: { kind: 'ask' as const, question: 'Which one?' },
    };
    expect(machine.next(asking, { type: 'paused', outcome: 'ok' }).state).toMatchObject({
      phase: 'waiting',
      reason: 'question',
    });
    const done = { phase: 'finish' as const, finish: { kind: 'done' as const, text: 'Hi' } };
    expect(() => machine.next(done, { type: 'paused', outcome: 'ok' })).toThrow(
      'No transition from finish on paused',
    );
  });
});
