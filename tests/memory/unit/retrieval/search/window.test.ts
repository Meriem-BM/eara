import { inPeriod, searchWindow } from '@memory/retrieval/search/window.ts';
import { describe, expect, it } from 'vitest';
import { plan } from '../../../support/read-harness.ts';

const now = new Date('2026-12-08T10:00:00Z');

describe('searchWindow', () => {
  it("prefers the caller's asOf over the planner's", () => {
    const planned = plan('x', { timeRef: { asOf: '2026-10-01T00:00:00Z' } });
    expect(searchWindow(planned, new Date('2026-11-01T00:00:00Z'), now).asOf).toEqual(
      new Date('2026-11-01T00:00:00Z'),
    );
    expect(searchWindow(planned, undefined, now).asOf).toEqual(new Date('2026-10-01T00:00:00Z'));
  });

  it('treats an asOf that is not in the past as the current view', () => {
    expect(searchWindow(plan('x'), now, now).asOf).toBeNull();
    expect(searchWindow(plan('x'), new Date('2027-01-01T00:00:00Z'), now).asOf).toBeNull();
  });

  it('reads the period, open on either side', () => {
    const window = searchWindow(
      plan('x', { timeRef: { from: '2026-11-01T00:00:00Z' } }),
      undefined,
      now,
    );
    expect(inPeriod(new Date('2026-11-02T00:00:00Z'), window)).toBe(true);
    expect(inPeriod(new Date('2026-10-31T00:00:00Z'), window)).toBe(false);
  });
});
