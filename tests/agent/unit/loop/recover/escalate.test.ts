import { escalationReply } from '@agent/loop/recover/escalate.ts';
import { describe, expect, it } from 'vitest';

describe('the escalation reply', () => {
  it('says it stopped, how to pick it up again, and what it had found', () => {
    expect(escalationReply(0)).toBe(
      "I couldn't finish: something I rely on isn't answering right now. Say \"try again\" and I'll pick up where I left off.",
    );
    expect(escalationReply(2)).toContain('I had found 2 things so far.');
    expect(escalationReply(1)).toContain('I had found 1 thing so far.');
  });
});
