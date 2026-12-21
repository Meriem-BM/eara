import { readDate } from '@channels/email/parse/dates.ts';
import { describe, expect, it } from 'vitest';

describe('the date above a forwarded message', () => {
  it.each([
    ['Mon, Nov 30, 2026 at 4:15 PM', '2026-11-30T16:15:00Z'],
    ['mar. 1 déc. 2026 à 09:05', '2026-12-01T09:05:00Z'],
    ['2026年11月30日 16:15', '2026-11-30T16:15:00Z'],
    ['30 ноября 2026 г., 16:15', '2026-11-30T16:15:00Z'],
    ['Mon, 30 Nov 2026 16:15:00 +0100', '2026-11-30T15:15:00Z'],
    ['2026年11月30日周一 下午4:15', '2026-11-30T16:15:00Z'],
    ['2026年11月30日(月) 午後4:15', '2026-11-30T16:15:00Z'],
    ['2026년 11월 30일 (월) 오후 4:15', '2026-11-30T16:15:00Z'],
    ['Δευ, 30 Νοε 2026 στις 4:15 μ.μ.', '2026-11-30T16:15:00Z'],
  ])('reads %s', (written, iso) => {
    expect(readDate(written)).toEqual(new Date(iso));
  });

  it('gives no date rather than guess the order of day and month', () => {
    expect(readDate('30/11/2026 16:15')).toBeNull();
  });
});
