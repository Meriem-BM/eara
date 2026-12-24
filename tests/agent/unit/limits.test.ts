import { limitReached } from '@agent/limits.ts';
import { describe, expect, it } from 'vitest';

const limits = { perMinute: 10, perPerson: 100, perCompany: 300, overall: 1000 };
const counts = { lastMinute: 9, today: 99, companyToday: 299, everyoneToday: 999 };

describe('limitReached', () => {
  it('lets the last question under every limit through', () => {
    expect(limitReached(counts, limits)).toBeNull();
  });

  it.each([
    ['minute', { lastMinute: 10 }],
    ['person', { today: 100 }],
    ['company', { companyToday: 300 }],
    ['everyone', { everyoneToday: 1000 }],
  ])('names the limit: %s', (limit, reached) => {
    expect(limitReached({ ...counts, ...reached }, limits)).toBe(limit);
  });
});
