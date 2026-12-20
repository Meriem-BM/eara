import { MAX_RETRIES } from '@llm/runtime/retry.ts';
import { callStructured } from '@llm/runtime/structured-call.ts';
import { captureLogs } from '@support/mocks/ai-sdk.ts';
import { APICallError } from 'ai';
import { MockLanguageModelV4 } from 'ai/test';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

const Schema = z.object({ ok: z.boolean() });

const reply = (text: string) => ({
  content: [{ type: 'text' as const, text }],
  finishReason: { unified: 'stop' as const, raw: 'stop' },
  usage: {
    inputTokens: { total: 10, noCache: 10, cacheRead: 0, cacheWrite: 0 },
    outputTokens: { total: 5, text: 5, reasoning: 0 },
  },
  warnings: [],
});

/** Never answers: waits until the attempt's signal aborts, like a stuck HTTP request. */
const hang = (signal: AbortSignal | undefined) =>
  new Promise<never>((_, reject) => {
    signal?.addEventListener('abort', () => reject(signal.reason), { once: true });
  });

/** A model whose n-th call (from 0) is answered by `respond(n, signal)`. */
function scriptedModel(
  respond: (call: number, signal: AbortSignal | undefined) => Promise<string>,
) {
  let calls = 0;
  return new MockLanguageModelV4({
    modelId: 'mock-model',
    doGenerate: async ({ abortSignal }) => reply(await respond(calls++, abortSignal)),
  });
}

const call = (model: MockLanguageModelV4) =>
  callStructured({
    task: 'test',
    model,
    modelRef: 'openai:mock-model',
    system: 'SYSTEM',
    userMessage: 'USER',
    schema: Schema,
    timeoutMs: 30,
    telemetry: captureLogs().telemetry,
    retryDelayMs: 1,
  });

describe('callStructured timeouts', () => {
  it('gives each attempt its own timeout, so one stuck request is retried', async () => {
    const model = scriptedModel((n, signal) =>
      n === 0 ? hang(signal) : Promise.resolve('{"ok":true}'),
    );
    await expect(call(model)).resolves.toEqual({ ok: true });
    expect(model.doGenerateCalls).toHaveLength(2);
  });

  it('logs the cached part of the input', async () => {
    const logs = captureLogs();
    const model = new MockLanguageModelV4({
      modelId: 'mock-model',
      doGenerate: async () => ({
        ...reply('{"ok":true}'),
        usage: {
          inputTokens: { total: 1000, noCache: 200, cacheRead: 800, cacheWrite: 0 },
          outputTokens: { total: 5, text: 5, reasoning: 0 },
        },
      }),
    });
    await callStructured({
      task: 'test',
      model,
      modelRef: 'openai:mock-model',
      system: 'SYSTEM',
      userMessage: 'USER',
      schema: Schema,
      timeoutMs: 30,
      telemetry: logs.telemetry,
    });
    expect(logs.entries).toMatchObject([{ inputTokens: 1000, cachedInputTokens: 800 }]);
  });

  it('gives up after the bounded retries, saying the provider is unavailable', async () => {
    const model = scriptedModel((_, signal) => hang(signal));
    await expect(call(model)).rejects.toMatchObject({ code: 'unavailable' });
    expect(model.doGenerateCalls).toHaveLength(MAX_RETRIES + 1);
  });

  it('does not retry output that fails the schema', async () => {
    const model = scriptedModel(async () => '{"ok":"yes"}');
    await expect(call(model)).rejects.toMatchObject({ code: 'model_output_invalid' });
    expect(model.doGenerateCalls).toHaveLength(1);
  });

  it('keeps provider request data out of the terminal error', async () => {
    const providerError = new APICallError({
      message: 'provider details',
      url: 'https://example.test',
      statusCode: 503,
      requestBodyValues: { input: 'private transcript' },
    });
    const model = scriptedModel(async () => {
      throw providerError;
    });
    const error: unknown = await call(model).catch((error: unknown) => error);
    expect(error).toMatchObject({
      code: 'unavailable',
      message: 'The model provider is unavailable (HTTP 503)',
    });
    expect(error).not.toHaveProperty('requestBodyValues');
    expect(error).not.toHaveProperty('cause');
    expect(model.doGenerateCalls).toHaveLength(MAX_RETRIES + 1);
  });

  it('a provider refusal that retrying cannot fix is not unavailable', async () => {
    const model = scriptedModel(async () => {
      throw new APICallError({
        message: 'bad request',
        url: 'https://example.test',
        statusCode: 400,
        requestBodyValues: {},
        isRetryable: false,
      });
    });
    const error: unknown = await call(model).catch((error: unknown) => error);
    expect(error).toMatchObject({ message: 'Model provider request failed (HTTP 400)' });
    expect(error).not.toHaveProperty('code');
    expect(model.doGenerateCalls).toHaveLength(1);
  });
});
