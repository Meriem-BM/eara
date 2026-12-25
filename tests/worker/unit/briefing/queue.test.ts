import type { BriefingCandidate } from '@eara/core';
import { dayOwed } from '@worker/briefing/queue.ts';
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

describe('dayOwed', () => {
  it('is due once the local hour is reached, once per local day', () => {
    // 23:30 UTC on the 13th is 08:30 on the 14th in Tokyo.
    const now = new Date('2026-12-13T23:30:00Z');
    expect(dayOwed(candidate(), new Date('2026-12-13T22:30:00Z'))).toBeNull();
    expect(dayOwed(candidate(), now)).toBe('2026-12-14');
    expect(dayOwed(candidate({ lastBriefingOn: '2026-12-14' }), now)).toBeNull();
    expect(dayOwed(candidate({ lastBriefingOn: '2026-12-13' }), now)).toBe('2026-12-14');
  });
});
