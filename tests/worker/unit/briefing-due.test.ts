import type { BriefingCandidate } from '@eara/core';
import { briefingDue } from '@worker/briefing/due.ts';
import { describe, expect, it } from 'vitest';

const candidate = (overrides: Partial<BriefingCandidate> = {}): BriefingCandidate => ({
  workspaceId: 'w',
  founderId: 'p',
  timezone: 'Asia/Tokyo',
  briefingHour: 8,
  lastBriefingOn: null,
  telegramChatId: '1001',
  ...overrides,
});

describe('briefingDue', () => {
  it('is due once the local hour is reached, once per local day', () => {
    // 23:30 UTC on the 13th is 08:30 on the 14th in Tokyo.
    const now = new Date('2026-12-13T23:30:00Z');
    expect(briefingDue(candidate(), new Date('2026-12-13T22:30:00Z'))).toEqual({ due: false });
    expect(briefingDue(candidate(), now)).toEqual({ due: true, localDate: '2026-12-14' });
    expect(briefingDue(candidate({ lastBriefingOn: '2026-12-14' }), now)).toEqual({ due: false });
    expect(briefingDue(candidate({ lastBriefingOn: '2026-12-13' }), now)).toEqual({
      due: true,
      localDate: '2026-12-14',
    });
  });
});
