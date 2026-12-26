import { createEvidence } from '@agent/loop/answer/evidence.ts';
import { describe, expect, it } from 'vitest';

describe('the evidence', () => {
  it('gives a live item a new ref once what it says has changed', () => {
    const evidence = createEvidence();
    const [open] = evidence.add([{ type: 'live', id: 'issue#19', text: 'issue #19 (open)' }]);
    const [closed] = evidence.add([{ type: 'live', id: 'issue#19', text: 'issue #19 (closed)' }]);
    const [again] = evidence.add([{ type: 'live', id: 'issue#19', text: 'issue #19 (closed)' }]);

    expect(closed?.ref).not.toBe(open?.ref);
    expect(evidence.get(closed?.ref ?? '')).toMatchObject({ text: 'issue #19 (closed)' });
    expect(again?.ref).toBe(closed?.ref);
  });
});
