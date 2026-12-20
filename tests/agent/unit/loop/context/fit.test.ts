import { estimateTokens, fitContext } from '@agent/loop/context/fit.ts';
import type { ChatMessage } from '@eara/core';
import { describe, expect, it } from 'vitest';

// Fitting what the model reads into its budget: older tool results give way first.

const big = (n: number) => 'x'.repeat(n);
const step = (id: string, chars: number): ChatMessage[] => [
  { role: 'assistant', toolCalls: [{ id, name: 'look', input: {} }] },
  {
    role: 'tool',
    results: [
      { callId: id, name: 'look', output: big(chars), isError: false, brief: `brief ${id}` },
    ],
  },
];
const conversation = (...chars: number[]): ChatMessage[] => [
  { role: 'user', content: 'When do we launch?' },
  ...chars.flatMap((n, index) => step(`c${index}`, n)),
];
const outputs = (messages: readonly ChatMessage[]) =>
  messages.flatMap((m) => (m.role === 'tool' ? m.results.map((r) => r.output) : []));

describe('fitting the context', () => {
  it('under budget, nothing changes', () => {
    const messages = conversation(400, 400);
    expect(fitContext(messages, 10_000)).toMatchObject({ messages, shortened: 0 });
  });

  it('shortens the oldest results first, until it fits', () => {
    const messages = conversation(4_000, 4_000, 4_000);
    const fitted = fitContext(messages, 2_500);
    expect(outputs(fitted.messages)).toEqual(['brief c0', big(4_000), big(4_000)]);
    expect(fitted.shortened).toBe(1);
    expect(fitted.tokens).toBeLessThanOrEqual(2_500);
  });

  it('the newest tool message is kept whole even over budget', () => {
    const fitted = fitContext(conversation(4_000, 8_000), 100);
    expect(outputs(fitted.messages)).toEqual(['brief c0', big(8_000)]);
    expect(fitted.tokens).toBeGreaterThan(100);
  });

  it('a small result after the reads does not take their place', () => {
    // A repair, a question's answer or an approval's result, pushed after what was read.
    const sentBack: ChatMessage = {
      role: 'tool',
      results: [
        { callId: 'c1', name: 'answer', output: '{"error":{"code":"incomplete"}}', isError: true },
      ],
    };
    const fitted = fitContext([...conversation(4_000, 4_000), sentBack], 100);
    expect(outputs(fitted.messages)).toEqual([
      'brief c0',
      big(4_000),
      '{"error":{"code":"incomplete"}}',
    ]);
  });

  it('fitting keeps one result for every call, in order', () => {
    const ids = (messages: readonly ChatMessage[]) =>
      messages.flatMap((m) => (m.role === 'tool' ? m.results.map((r) => r.callId) : []));
    const messages = conversation(4_000, 4_000, 4_000, 4_000);
    expect(ids(fitContext(messages, 10).messages)).toEqual(ids(messages));
  });

  it('a result already shorter than its brief is left as it is', () => {
    const messages = conversation(4, 4_000, 4_000);
    const fitted = fitContext(messages, 1_500);
    expect(outputs(fitted.messages)[0]).toBe(big(4));
  });

  it('what people wrote is never shortened', () => {
    const messages: ChatMessage[] = [{ role: 'user', content: big(40_000) }];
    expect(fitContext(messages, 10).messages).toEqual(messages);
    expect(estimateTokens(big(40_000))).toBe(10_000);
  });
});
