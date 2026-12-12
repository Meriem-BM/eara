import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createModels } from '@llm/index.ts';
import { readLlmEnv } from '@llm/runtime/config.ts';
import { costUsd } from '@llm/runtime/prices.ts';
import { loadPrompt } from '@llm/runtime/prompts.ts';
import { describe, expect, it } from 'vitest';

const env = {
  OPENAI_API_KEY: 'sk-test-secret',
  MODEL_EXTRACT: 'openai:model-a',
  MODEL_RESOLVE: 'openai:model-b',
  MODEL_PLAN: 'openai:model-d',
  MODEL_ANSWER: 'openai:model-e',
  MODEL_EMBED: 'openai:embed-c',
};

describe('readLlmEnv', () => {
  it('parses provider:model references and a default timeout', () => {
    expect(readLlmEnv(env)).toMatchObject({
      MODEL_EXTRACT: 'openai:model-a',
      LLM_TIMEOUT_MS: 60_000,
    });
  });

  it('names missing or invalid variables without printing any value', () => {
    const attempt = () => readLlmEnv({ ...env, MODEL_EXTRACT: 'model-a', MODEL_EMBED: undefined });
    expect(attempt).toThrow('Missing or invalid env: MODEL_EXTRACT, MODEL_EMBED');
    expect(() => readLlmEnv({ ...env, MODEL_RESOLVE: 'acme:model' })).toThrow(/MODEL_RESOLVE/);
    expect(() => readLlmEnv({ ...env, MODEL_PLAN: undefined, MODEL_ANSWER: '' })).toThrow(
      'Missing or invalid env: MODEL_PLAN, MODEL_ANSWER',
    );
    try {
      readLlmEnv({ ...env, MODEL_EXTRACT: '' });
    } catch (error) {
      expect(String(error)).not.toContain('sk-test-secret');
    }
  });
});

describe('readLlmEnv with .env.example values', () => {
  it('treats an empty optional setting as not set, as the example file leaves them', () => {
    const parsed = readLlmEnv({
      ...env,
      MODEL_JUDGE: '',
      MODEL_JUDGE_RECALL: '',
      JUDGE_TEMPERATURE: '',
    });
    expect(parsed.MODEL_JUDGE).toBeUndefined();
    expect(parsed.MODEL_JUDGE_RECALL).toBeUndefined();
    expect(parsed.JUDGE_TEMPERATURE).toBeUndefined();
  });

  it('still rejects an empty required setting', () => {
    expect(() => readLlmEnv({ ...env, MODEL_ANSWER: '' })).toThrow(/MODEL_ANSWER/);
  });
});

describe('costUsd', () => {
  const prices = {
    'openai:model-a': { inputPerMillion: 2, cachedInputPerMillion: 0.1, outputPerMillion: 8 },
    'openai:embed-c': { inputPerMillion: 0.02 },
  };

  it('prices input and output tokens per million', () => {
    const tokens = { input: 1_000_000, cachedInput: 0, output: 500_000 };
    expect(costUsd(prices, 'openai:model-a', tokens)).toBe(6);
    expect(costUsd(prices, 'openai:embed-c', { ...tokens, output: 0 })).toBe(0.02);
  });

  it('prices the cached part of the input at the cached rate', () => {
    // 600k uncached at $2 + 400k cached at $0.10 = $1.24.
    const tokens = { input: 1_000_000, cachedInput: 400_000, output: 0 };
    expect(costUsd(prices, 'openai:model-a', tokens)).toBeCloseTo(1.24);
    // No cached rate known: all input at the normal rate.
    expect(costUsd(prices, 'openai:embed-c', tokens)).toBeCloseTo(0.02);
  });

  it('returns undefined for a model without a price', () => {
    const tokens = { input: 10, cachedInput: 0, output: 10 };
    expect(costUsd(prices, 'openai:unknown', tokens)).toBeUndefined();
  });
});

describe('loadPrompt', () => {
  it('loads the shipped prompts', async () => {
    expect(await loadPrompt('extract', 1)).toContain('exact');
    expect(await loadPrompt('resolve', 1)).toContain('supersedes');
    expect(await loadPrompt('plan', 1)).toContain('wantsWording');
    expect(await loadPrompt('answer', 1)).toContain('abstained');
  });

  it('fails for a missing or empty prompt', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'eara-prompts-'));
    await mkdir(path.join(dir, 'empty'));
    await writeFile(path.join(dir, 'empty', 'v1.md'), '  \n');
    await expect(loadPrompt('missing', 1, dir)).rejects.toThrow(/ENOENT/);
    await expect(loadPrompt('empty', 1, dir)).rejects.toThrow('prompt empty/v1 is empty');
  });
});

describe('createModels', () => {
  it('builds every adapter from config, each reporting its prompt and model', async () => {
    const models = await createModels(readLlmEnv(env), () => {});
    expect({
      embedder: models.embedder.version,
      extractor: models.extractor.version,
      resolver: models.resolver.version,
      planner: models.planner.version,
      answerer: models.answerer.version,
    }).toEqual({
      embedder: 'embed/openai:embed-c@768',
      extractor: expect.stringMatching(/^extract@v1-[0-9a-f]{6}\/openai:model-a$/),
      resolver: expect.stringMatching(/^resolve@v1-[0-9a-f]{6}\/openai:model-b$/),
      planner: expect.stringMatching(/^plan@v1-[0-9a-f]{6}\/openai:model-d$/),
      answerer: expect.stringMatching(/^answer@v1-[0-9a-f]{6}\/openai:model-e$/),
    });
  });
});
