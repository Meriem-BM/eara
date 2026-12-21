import { withReply } from '@agent/loop/recover/resume.ts';
import type { RunState } from '@agent/loop/state/run-state.ts';
import { describe, expect, it } from 'vitest';

describe("the asker's reply to a question", () => {
  it('answers every call of the asking step, then follows as their message', () => {
    const state = {
      messages: [
        { role: 'user', content: 'When is the launch?' },
        {
          role: 'assistant',
          toolCalls: [
            { id: 'c1', name: 'search_memory', input: { query: 'launch' } },
            { id: 'c2', name: 'clarify', input: { question: 'Which launch?' } },
          ],
        },
      ],
    } as unknown as RunState;
    withReply(state, 'The Paylane one');
    const [results, reply] = state.messages.slice(2);
    expect(results).toMatchObject({
      role: 'tool',
      results: [
        { callId: 'c1', isError: true },
        { callId: 'c2', isError: false, output: '{"asked":true}' },
      ],
    });
    expect(reply).toEqual({
      role: 'user',
      content: '<reply_from_asker>\n"The Paylane one"\n</reply_from_asker>',
    });
  });
});
