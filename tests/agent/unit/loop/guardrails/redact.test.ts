import { redactReply } from '@agent/loop/guardrails/redact.ts';
import { en } from '@agent/wording/en.ts';
import { describe, expect, it } from 'vitest';

// The last look at a reply before it goes out.

const CALENDAR = 'Dentist with Dr Martin, Tue 13 Jan 15:00–15:30';
const NOTHING = { shared: false, calendarTexts: [], change: null, removed: [], wording: en };

describe('the last check on a reply', () => {
  it("the last check removes a secret, and a calendar's words in a group", () => {
    expect(redactReply('The key is sk-proj-abcdefghijklmnopqrstuvwx.', NOTHING)).toEqual({
      answer: 'The key is [removed: api_key].',
      edits: ['secret'],
    });
    const group = { ...NOTHING, shared: true, calendarTexts: [CALENDAR] };
    expect(redactReply('Sara has the dentist with Dr Martin, Tue 13 Jan.', group)).toEqual({
      answer: "I can't share that here: ask me in a private chat.",
      edits: ['calendar'],
    });
    // In a private chat, their own calendar is theirs to read.
    expect(redactReply(`You have: ${CALENDAR}.`, { ...group, shared: false }).edits).toEqual([]);
  });

  it('it says what was left out of the message', () => {
    expect(
      redactReply('Noted.', { ...NOTHING, removed: ['password', 'api_key', 'password'] }),
    ).toEqual({
      answer:
        "Noted.\n\n(I left out what looked like a password and an API key; I don't keep those.)",
      edits: ['noted'],
    });
  });

  it('an ordinary reply passes unchanged', () => {
    const answer = 'The launch moved to January 20, Sara decided it on Nov 12.';
    const group = { ...NOTHING, shared: true, calendarTexts: [CALENDAR] };
    expect(redactReply(answer, group)).toEqual({ answer, edits: [] });
  });
});
