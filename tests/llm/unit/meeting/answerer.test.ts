import { voiceAnswerer } from '@llm/meeting/answerer.ts';
import { earaPrompts } from '@llm/setup/prompts.ts';
import { APICallError, simulateReadableStream } from 'ai';
import { MockLanguageModelV4 } from 'ai/test';
import { describe, expect, it, vi } from 'vitest';

const DOWN = new APICallError({
  message: 'down',
  url: 'https://example.test',
  statusCode: 503,
  requestBodyValues: { input: 'private talk' },
});

const INPUT = {
  asker: 'Omar',
  question: 'When do we launch?',
  recent: [],
  found: '',
  names: [],
  canHandOver: true,
};

/** Says one sentence, then the provider fails. */
const failingMidway = () =>
  new MockLanguageModelV4({
    modelId: 'mock-model',
    doStream: async () => ({
      stream: simulateReadableStream({
        chunks: [
          { type: 'stream-start', warnings: [] },
          { type: 'text-start', id: '1' },
          { type: 'text-delta', id: '1', delta: 'January 20. And ' },
          { type: 'error', error: DOWN },
        ],
      }),
    }),
  });

const refusing = () =>
  new MockLanguageModelV4({
    modelId: 'mock-model',
    doStream: async () => {
      throw DOWN;
    },
  });

function answererOn(model: MockLanguageModelV4) {
  const failures: unknown[] = [];
  const answerer = voiceAnswerer.create({
    model,
    modelRef: 'openai:mock-model',
    prompt: 'SYSTEM',
    timeoutMs: 1_000,
    prompts: earaPrompts({
      log: () => {},
      prices: {},
      onFailure: (call) => failures.push(call),
    }),
  });
  return { answerer, failures };
}

/** Hands the request over instead of answering. */
const handingOver = (topic = 'the Fernway price') =>
  new MockLanguageModelV4({
    modelId: 'mock-model',
    doStream: async () => ({
      stream: simulateReadableStream({
        chunks: [
          { type: 'stream-start', warnings: [] },
          {
            type: 'tool-call',
            toolCallId: '1',
            toolName: 'hand_over',
            input: JSON.stringify({ topic }),
          },
          {
            type: 'finish',
            finishReason: { unified: 'tool-calls', raw: 'tool_calls' },
            usage: {
              inputTokens: { total: 10, noCache: 10, cacheRead: 0, cacheWrite: 0 },
              outputTokens: { total: 5, text: 5, reasoning: 0 },
            },
          },
        ],
      }),
    }),
  });

describe('spoken answer', () => {
  it('is told who asks, so "I" is never someone else', async () => {
    const model = handingOver();
    await answererOn(model).answerer.stream(INPUT, () => {}, new AbortController().signal);
    expect(JSON.stringify(model.doStreamCalls[0]?.prompt)).toContain('Asker: \\"Omar\\"');
  });

  it('hands over what takes longer, and is only offered that when it may', async () => {
    const model = handingOver();
    const { answerer } = answererOn(model);
    const signal = new AbortController().signal;
    const answer = await answerer.stream(INPUT, () => {}, signal);
    expect(answer).toEqual({ text: '', handOver: { topic: 'the Fernway price' } });
    await answerer.stream({ ...INPUT, canHandOver: false }, () => {}, signal).catch(() => {});
    const offered = model.doStreamCalls.map(({ tools }) => tools?.length ?? 0);
    expect(offered).toEqual([1, 0]);
  });

  it('still hands over when it wrote too much, or nothing, about what it is', async () => {
    for (const topic of [
      'how the Fernway and Northwind prices changed since the March renewal',
      '',
    ]) {
      const { answerer } = answererOn(handingOver(topic));
      const answer = await answerer.stream(INPUT, () => {}, new AbortController().signal);
      expect(answer.handOver).toEqual({ topic: 'what you asked' });
    }
  });

  it('fails, counted and without printing anything, when the provider does', async () => {
    const printed = vi.spyOn(console, 'error').mockImplementation(() => {});
    for (const model of [refusing(), failingMidway()]) {
      const { answerer, failures } = answererOn(model);
      const answer = answerer.stream(INPUT, () => {}, new AbortController().signal);
      await expect(answer).rejects.toMatchObject({ code: 'unavailable' });
      expect(failures).toMatchObject([{ task: 'voice-answer', model: 'openai:mock-model' }]);
    }
    expect(printed).not.toHaveBeenCalled();
    printed.mockRestore();
  });

  it('counts no failure when the answer is no longer wanted', async () => {
    const { answerer, failures } = answererOn(failingMidway());
    const caller = new AbortController();
    caller.abort();
    await expect(answerer.stream(INPUT, () => {}, caller.signal)).rejects.toThrow();
    expect(failures).toEqual([]);
  });
});
