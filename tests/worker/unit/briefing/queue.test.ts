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
  telegramLinkedAt: new Date('2026-12-01T00:00:00Z'),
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

  it('starts the next morning for someone who linked after the hour', () => {
    // 20:48 in Tokyo on the 14th, then 07:59 the same day.
    const evening = candidate({ telegramLinkedAt: new Date('2026-12-14T11:48:00Z') });
    const early = candidate({ telegramLinkedAt: new Date('2026-12-13T22:59:00Z') });
    const thatEvening = new Date('2026-12-14T11:49:00Z');
    expect(dayOwed(evening, thatEvening)).toBeNull();
    expect(dayOwed(evening, new Date('2026-12-14T23:00:00Z'))).toBe('2026-12-15');
    expect(dayOwed(early, thatEvening)).toBe('2026-12-14');
  });
});
