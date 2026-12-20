import { checkRequest } from '@agent/loop/checks/incoming.ts';
import { people, scopeOf } from '@support/harnesses/write.ts';
import { describe, expect, it } from 'vitest';

// Only what the asker wrote is noted back to them; a secret someone else posted nearby
// is taken out and counted, but not mentioned.

describe('checking a request', () => {
  it("notes only the asker's own secrets, and counts the others", () => {
    const checked = checkRequest({
      scope: scopeOf(people.sara),
      surface: 'chat',
      origin: 'telegram',
      channelRef: 'telegram:group',
      question: 'When is the launch?',
      allowNoReply: false,
      recentMessages: [{ speaker: 'Omar', text: 'wifi password: Tr0ub4dor&3', at: new Date(0) }],
    });
    expect(checked.removed).toEqual([]);
    expect(checked.hidden).toBe(1);
    expect(checked.request.recentMessages?.[0]?.text).toBe('wifi password: [removed: password]');
  });
});
