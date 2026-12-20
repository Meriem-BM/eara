import type { CheckedReply } from '@agent/loop/answer/citations.ts';
import { assessCompletion, needsRepair, repairMessage } from '@agent/loop/evaluate/completion.ts';
import type { AnswerInput } from '@agent/tools/run/finish.ts';
import { describe, expect, it } from 'vitest';

const goal = {
  text: 'Launch and owner',
  parts: [
    { id: 'date', text: 'the launch date' },
    { id: 'owner', text: 'who owns it' },
  ],
};
const answered = (parts: AnswerInput['parts']): AnswerInput => ({
  answer: 'January 20.',
  abstained: false,
  citations: [],
  ...(parts === undefined ? {} : { parts }),
});
const reply = (claims: CheckedReply['claims'] = [], abstained = false): CheckedReply => ({
  answer: 'January 20.',
  abstained,
  citations: [],
  rejected: 0,
  claims,
});

describe('the completion check', () => {
  it('names a declared part the answer left out', () => {
    const completion = assessCompletion(goal, answered([{ id: 'date', status: 'done' }]), reply());
    expect(completion.unaccounted).toEqual([{ id: 'owner', text: 'who owns it' }]);
    expect(needsRepair(completion)).toBe(true);
    expect(repairMessage(completion)).toContain('"who owns it"');
  });

  it('a blocked part with its reason is accounted for, but counted', () => {
    const completion = assessCompletion(
      goal,
      answered([
        { id: 'date', status: 'done' },
        { id: 'owner', status: 'blocked', note: 'not found' },
        { id: 'budget', status: 'done' },
      ]),
      reply(),
    );
    expect(completion).toEqual({
      unaccounted: [],
      blocked: [{ part: { id: 'owner', text: 'who owns it' }, note: 'not found' }],
      unsupported: [],
    });
    expect(needsRepair(completion)).toBe(false);
  });

  it('an abstention is not sent back for its parts', () => {
    const abstaining = { ...answered(undefined), abstained: true };
    const completion = assessCompletion(goal, abstaining, reply([], true));
    expect(needsRepair(completion)).toBe(false);
  });

  it('without parts, only unsupported claims count', () => {
    const completion = assessCompletion(
      null,
      answered(undefined),
      reply([
        { claim: 'The launch is January 20.', supported: true },
        { claim: 'Omar owns it.', supported: false },
      ]),
    );
    expect(completion).toEqual({ unaccounted: [], blocked: [], unsupported: ['Omar owns it.'] });
    expect(repairMessage(completion)).toContain('"Omar owns it."');
  });
});
