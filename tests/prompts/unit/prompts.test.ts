import { inspect } from 'node:util';
import type { CallLog } from '@eara/prompts';
import { createPrompts, MAX_RETRIES, PromptError } from '@eara/prompts';
import { APICallError, createGateway } from 'ai';
import { MockLanguageModelV4 } from 'ai/test';
import { describe, expect, it, vi } from 'vitest';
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

  it('names the answer without the slashes of a prompt in a folder, which providers refuse', async () => {
    const model = scriptedModel(async () => '{"ok":true}');
    await kit()
      .prompts.define({ name: 'judges/answer', version: 1, text: 'SYSTEM', output: Schema })
      .on({ model, modelRef: 'openai:mock-model', timeoutMs: 30 })
      .run('USER');
    expect(model.doGenerateCalls[0]?.responseFormat).toMatchObject({ name: 'judges_answer' });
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
  it('reports a call that failed after every try, not one its caller gave up on', async () => {
    const failures: unknown[] = [];
    const prompts = createPrompts({ log: () => {}, onFailure: (call) => failures.push(call) });
    const run = (respond: Parameters<typeof scriptedModel>[0], signal?: AbortSignal) =>
      testPrompt(prompts)
        .on({
          model: scriptedModel(respond),
          modelRef: 'openai:mock-model',
          timeoutMs: 30,
          retryDelayMs: 1,
        })
        .run('USER', { signal });

    await expect(
      run(async (n) => (n === 0 ? hang(AbortSignal.timeout(1)) : '{"ok":true}')),
    ).resolves.toEqual({ ok: true });
    await expect(run((_, signal) => hang(signal), AbortSignal.timeout(1))).rejects.toThrow();
    expect(failures).toEqual([]);

    await expect(run((_, signal) => hang(signal))).rejects.toThrow(PromptError);
    expect(failures).toEqual([{ task: 'test', model: 'openai:mock-model', reason: 'timeout' }]);
  });

  it.each([
    ['no_credit', 429, { error: { type: 'insufficient_quota', code: 'credit_balance_exhausted' } }],
    ['rate_limited', 429, { error: { code: 'rate_limit_exceeded' } }],
    ['provider_down', 503, undefined],
  ])('says why a call failed: %s', async (reason, statusCode, data) => {
    const failures: unknown[] = [];
    const prompts = createPrompts({ log: () => {}, onFailure: (call) => failures.push(call) });
    const model = scriptedModel(async () => {
      throw new APICallError({
        message: 'failed',
        url: 'https://example.test',
        statusCode,
        data,
        requestBodyValues: {},
      });
    });
    const run = testPrompt(prompts)
      .on({ model, modelRef: 'openai:mock-model', timeoutMs: 30, retryDelayMs: 1 })
      .run('USER');
    await expect(run).rejects.toThrow();
    expect(failures).toMatchObject([{ reason }]);
  });

  it.each([
    ['no_credit', 402, 1],
    ['bad_key', 401, 1],
    ['rate_limited', 429, 3],
    ['provider_down', 503, 3],
    ['refused', 400, 1],
  ])('reads a failure from the gateway: %s', async (reason, status, calls) => {
    const fetch = vi.fn(async () =>
      Response.json({ error: { message: 'about USER', type: 'some_type' } }, { status }),
    );
    const failures: unknown[] = [];
    const prompts = createPrompts({ log: () => {}, onFailure: (call) => failures.push(call) });
    const error: unknown = await testPrompt(prompts)
      .on({
        model: createGateway({ apiKey: 'gw-test', fetch }).languageModel('openai/model-a'),
        modelRef: 'openai:model-a',
        timeoutMs: 1_000,
        retryDelayMs: 1,
      })
      .run('USER')
      .catch((thrown: unknown) => thrown);

    expect(failures).toMatchObject([{ reason }]);
    expect(fetch).toHaveBeenCalledTimes(calls);
    expect(inspect(error, { depth: 10 })).not.toContain('USER');
    // Work that failed for want of credit can go through later, once there is some.
    expect(error instanceof PromptError).toBe(!['refused', 'bad_key'].includes(reason));
  });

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

  it('counts what a call cost even when its output is refused', async () => {
    for (const refused of [
      reply('not json'),
      reply('{"ok":"yes"}'),
      { ...reply(''), finishReason: { unified: 'content-filter' as const, raw: 'filtered' } },
    ]) {
      const entries: CallLog[] = [];
      const costs: number[] = [];
      const prompts = createPrompts({
        log: (entry) => entries.push(entry),
        prices: { 'openai:mock-model': { inputPerMillion: 1, outputPerMillion: 1 } },
      });
      const model = new MockLanguageModelV4({
        modelId: 'mock-model',
        doGenerate: async () => refused,
      });
      const run = testPrompt(prompts)
        .on({ model, modelRef: 'openai:mock-model', timeoutMs: 30 })
        .run('USER', { onCost: (cost) => costs.push(cost) });

      await expect(run).rejects.toMatchObject({ code: 'output_invalid' });
      expect(entries).toMatchObject([{ inputTokens: 10, outputTokens: 5 }]);
      expect(costs).toEqual([0.000015]);
    }
  });

  it('stops at once when its caller gives up between two tries', async () => {
    const caller = new AbortController();
    const model = scriptedModel(async () => {
      setTimeout(() => caller.abort(), 5);
      throw new APICallError({
        message: 'down',
        url: 'https://example.test',
        statusCode: 503,
        requestBodyValues: {},
      });
    });
    const run = testPrompt()
      .on({ model, modelRef: 'openai:mock-model', timeoutMs: 30, retryDelayMs: 60_000 })
      .run('USER', { signal: caller.signal });

    await expect(run).rejects.toMatchObject({ name: 'AbortError' });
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
