import type { CallLog } from '@eara/prompts';
import { createPrompts, MAX_RETRIES, PromptError } from '@eara/prompts';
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

function kit() {
  const entries: CallLog[] = [];
  return { entries, prompts: createPrompts({ log: (entry) => entries.push(entry) }) };
}

const testPrompt = (prompts = kit().prompts) =>
  prompts.define({ name: 'test', version: 1, text: 'SYSTEM', output: Schema });

const call = (model: MockLanguageModelV4) =>
  testPrompt()
    .on({ model, modelRef: 'openai:mock-model', timeoutMs: 30, retryDelayMs: 1 })
    .run('USER');

describe('a prompt run on a model', () => {
  it('is labelled with its name, version, a hash of its text and the model', () => {
    const model = scriptedModel(async () => '{"ok":true}');
    const bound = testPrompt().on({ model, modelRef: 'openai:mock-model', timeoutMs: 30 });
    expect(bound.version).toMatch(/^test@v1-[0-9a-f]{6}\/openai:mock-model$/);
  });

  it('answers with output its schema checked', async () => {
    await expect(call(scriptedModel(async () => '{"ok":true}'))).resolves.toEqual({ ok: true });
  });

  it('can hand back the caller’s own error instead', async () => {
    const prompts = createPrompts({
      log: () => {},
      toError: (error) => new RangeError(error.code),
    });
    const model = scriptedModel(async () => '{"ok":"yes"}');
    const run = testPrompt(prompts).on({ model, modelRef: 'openai:mock-model', timeoutMs: 30 });
    await expect(run.run('USER')).rejects.toThrow(new RangeError('output_invalid'));
  });
});

describe('retries and failures', () => {
  it('gives each attempt its own timeout, so one stuck request is retried', async () => {
    const model = scriptedModel((n, signal) =>
      n === 0 ? hang(signal) : Promise.resolve('{"ok":true}'),
    );
    await expect(call(model)).resolves.toEqual({ ok: true });
    expect(model.doGenerateCalls).toHaveLength(2);
  });

  it('logs the cached part of the input', async () => {
    const logs = kit();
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
    await testPrompt(logs.prompts)
      .on({ model, modelRef: 'openai:mock-model', timeoutMs: 30 })
      .run('USER');
    expect(logs.entries).toMatchObject([{ inputTokens: 1000, cachedInputTokens: 800 }]);
  });

  it('gives up after the bounded retries, saying the provider is unavailable', async () => {
    const model = scriptedModel((_, signal) => hang(signal));
    await expect(call(model)).rejects.toMatchObject({ code: 'unavailable' });
    expect(model.doGenerateCalls).toHaveLength(MAX_RETRIES + 1);
  });

  it('does not retry output that fails the schema', async () => {
    const model = scriptedModel(async () => '{"ok":"yes"}');
    const failed = call(model);
    await expect(failed).rejects.toThrow(PromptError);
    await expect(failed).rejects.toMatchObject({ code: 'output_invalid' });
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
