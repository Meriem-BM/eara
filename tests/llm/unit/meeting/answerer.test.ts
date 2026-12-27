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

const INPUT = { question: 'When do we launch?', recent: [], found: '', names: [] };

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

describe('spoken answer', () => {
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
