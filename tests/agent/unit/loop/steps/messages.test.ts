import { answerToQuestion } from '@agent/loop/steps/messages.ts';
import type { ChatMessage } from '@eara/core';
import { describe, expect, it } from 'vitest';

describe("the asker's reply to a question", () => {
  it('answers every call of the asking step, then follows as their message', () => {
    const messages: ChatMessage[] = [
      { role: 'user', content: 'When is the launch?' },
      {
        role: 'assistant',
        toolCalls: [
          { id: 'c1', name: 'search_memory', input: { query: 'launch' } },
          { id: 'c2', name: 'clarify', input: { question: 'Which launch?' } },
        ],
      },
    ];
    const [results, reply] = answerToQuestion(messages, 'The Paylane one');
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
