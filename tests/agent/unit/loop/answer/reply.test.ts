import { createEvidence } from '@agent/loop/answer/evidence.ts';
import { replyFor } from '@agent/loop/answer/reply.ts';
import { UNNAMED_ASSISTANT } from '@agent/loop/setup/context.ts';
import { en } from '@agent/wording/en.ts';
import { testUuid } from '@support/mocks/runtime.ts';
import { expect, it } from 'vitest';

/** The reply of a run that stopped after finding this many things. */
async function stoppedAfter(found: number) {
  const evidence = createEvidence();
  evidence.add(
    Array.from({ length: found }, (_, index) => ({
      type: 'record' as const,
      id: testUuid(index + 1),
      text: 'We moved the launch.',
    })),
  );
  const reply = await replyFor(
    { kind: 'escalate', failed: 'model', resumeAt: { phase: 'step', finishOnly: false } },
    {
      evidence,
      assistant: UNNAMED_ASSISTANT,
      wording: en,
      cite: async () => [],
      unanswered: null,
      followUp: async () => '',
    },
  );
  return reply?.answer;
}

it('a run that has to stop says so, how to go on, and what it had found', async () => {
  expect(await stoppedAfter(0)).toBe(
    "I couldn't finish: something I rely on isn't answering right now. Say \"try again\" and I'll pick up where I left off.",
  );
  expect(await stoppedAfter(1)).toContain('I had found 1 thing so far.');
  expect(await stoppedAfter(2)).toContain('I had found 2 things so far.');
});
