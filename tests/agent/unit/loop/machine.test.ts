import { type Finish, type MachineEvent, type MachineState, next } from '@agent/loop/machine.ts';
import { describe, expect, it } from 'vitest';

const OPEN = { verdict: 'open' } as const;
const LAST = { verdict: 'finish_only', reason: 'steps' } as const;
const SPENT = { verdict: 'exhausted', reason: 'time' } as const;
const CALLS = [{ id: 'c1', name: 'search_memory', input: { query: 'launch' } }];
const ANSWER: Finish = {
  kind: 'answer',
  input: { answer: 'Feb 3.', abstained: false, citations: [] },
  callId: 'c9',
};

const ESCALATE: Finish = {
  kind: 'escalate',
  failed: 'model',
  resumeAt: { phase: 'step', finishOnly: false },
};

const CLARIFY: Finish = { kind: 'clarify', question: 'Which launch?', callId: 'c2' };
const APPROVE: Finish = {
  kind: 'approve',
  operationId: 'op-1',
  callId: 'c3',
  description: 'Book "Pricing review".',
};

const cases: [MachineState, MachineEvent, MachineState, string][] = [
  [
    { phase: 'act', calls: CALLS },
    { type: 'approval_needed', finish: APPROVE },
    { phase: 'finish', finish: APPROVE },
    'approval needed',
  ],
  [
    { phase: 'finish', finish: APPROVE },
    { type: 'paused', outcome: 'needs_approval' },
    {
      phase: 'waiting',
      for: 'input',
      reason: 'approve',
      resumeAt: { phase: 'step', finishOnly: false },
      outcome: 'needs_approval',
    },
    'paused',
  ],
  [
    { phase: 'finish', finish: CLARIFY },
    { type: 'paused', outcome: 'needs_clarification' },
    {
      phase: 'waiting',
      for: 'input',
      reason: 'clarify',
      resumeAt: { phase: 'step', finishOnly: false },
      outcome: 'needs_clarification',
    },
    'paused',
  ],
  [
    { phase: 'step', finishOnly: false },
    { type: 'model_unavailable' },
    { phase: 'finish', finish: ESCALATE },
    'escalate: model unavailable',
  ],
  [
    { phase: 'finish', finish: ESCALATE },
    { type: 'paused', outcome: 'escalated' },
    {
      phase: 'waiting',
      for: 'input',
      reason: 'escalate',
      resumeAt: { phase: 'step', finishOnly: false },
      outcome: 'escalated',
    },
    'paused',
  ],
  [
    { phase: 'evaluate' },
    { type: 'evaluated', budget: OPEN, progress: 'stalled' },
    { phase: 'step', finishOnly: false },
    'stalled',
  ],
  [
    { phase: 'evaluate' },
    { type: 'evaluated', budget: OPEN, progress: 'stuck' },
    { phase: 'step', finishOnly: true },
    'finish only: stalled',
  ],
  [
    { phase: 'evaluate' },
    { type: 'evaluated', budget: SPENT, progress: 'stuck' },
    { phase: 'finish', finish: { kind: 'out_of_budget' } },
    'out of budget: time',
  ],
  [{ phase: 'finish', finish: ANSWER }, { type: 'needs_repair' }, { phase: 'evaluate' }, 'repair'],
  [
    { phase: 'intake' },
    { type: 'admitted', budget: OPEN },
    { phase: 'step', finishOnly: false },
    'admitted',
  ],
  [
    { phase: 'intake' },
    { type: 'admitted', budget: LAST },
    { phase: 'step', finishOnly: true },
    'finish only: steps',
  ],
  [
    { phase: 'intake' },
    { type: 'admitted', budget: SPENT },
    { phase: 'finish', finish: { kind: 'out_of_budget' } },
    'out of budget: time',
  ],
  [
    { phase: 'step', finishOnly: false },
    { type: 'model_called', finish: ANSWER, calls: [] },
    { phase: 'finish', finish: ANSWER },
    'finishing call',
  ],
  [
    { phase: 'step', finishOnly: true },
    { type: 'model_called', finish: null, calls: CALLS },
    { phase: 'finish', finish: { kind: 'out_of_budget' } },
    'no finishing call on the last step',
  ],
  [
    { phase: 'step', finishOnly: false },
    { type: 'model_called', finish: null, calls: CALLS },
    { phase: 'act', calls: CALLS },
    'tool calls',
  ],
  [
    { phase: 'step', finishOnly: false },
    { type: 'model_timed_out' },
    { phase: 'step', finishOnly: true },
    'finish only: time',
  ],
  [
    { phase: 'step', finishOnly: true },
    { type: 'model_timed_out' },
    { phase: 'finish', finish: { kind: 'out_of_budget' } },
    'out of budget: time',
  ],
  [{ phase: 'act', calls: CALLS }, { type: 'calls_ran' }, { phase: 'evaluate' }, 'calls ran'],
  [
    { phase: 'evaluate' },
    { type: 'evaluated', budget: OPEN, progress: 'moving' },
    { phase: 'step', finishOnly: false },
    'admitted',
  ],
  [
    { phase: 'evaluate' },
    { type: 'evaluated', budget: LAST, progress: 'moving' },
    { phase: 'step', finishOnly: true },
    'finish only: steps',
  ],
  [
    { phase: 'evaluate' },
    { type: 'evaluated', budget: SPENT, progress: 'moving' },
    { phase: 'finish', finish: { kind: 'out_of_budget' } },
    'out of budget: time',
  ],
  [
    { phase: 'finish', finish: ANSWER },
    { type: 'replied', outcome: 'answered' },
    { phase: 'completed', outcome: 'answered' },
    'replied',
  ],
  [{ phase: 'act', calls: CALLS }, { type: 'crashed' }, { phase: 'failed' }, 'crashed'],
];

describe('the run machine', () => {
  it.each(cases)('from %o on %o goes to %o', (state, event, to, reason) => {
    expect(next(state, event)).toEqual({ state: to, reason });
  });

  it('refuses a transition the table has no row for', () => {
    expect(() =>
      next({ phase: 'act', calls: [] }, { type: 'replied', outcome: 'answered' }),
    ).toThrow('No transition from act on replied');
    expect(() => next({ phase: 'failed' }, { type: 'crashed' })).toThrow();
  });
});
