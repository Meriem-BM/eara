import { createLedger } from '@agent/loop/answer/ledger.ts';
import { describe, expect, it } from 'vitest';

describe('the ledger', () => {
  it('gives a live item a new ref once what it says has changed', () => {
    const ledger = createLedger();
    const [open] = ledger.add([{ type: 'live', id: 'issue#19', text: 'issue #19 (open)' }]);
    const [closed] = ledger.add([{ type: 'live', id: 'issue#19', text: 'issue #19 (closed)' }]);
    const [again] = ledger.add([{ type: 'live', id: 'issue#19', text: 'issue #19 (closed)' }]);

    expect(closed?.ref).not.toBe(open?.ref);
    expect(ledger.get(closed?.ref ?? '')).toMatchObject({ text: 'issue #19 (closed)' });
    expect(again?.ref).toBe(closed?.ref);
  });
});
