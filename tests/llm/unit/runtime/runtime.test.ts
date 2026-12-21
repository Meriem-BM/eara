import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createModels } from '@llm/index.ts';
import { readLlmEnv } from '@llm/runtime/config.ts';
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
      MODEL_AGENT: '',
      MODEL_CHECK: '',
      VOICE_TIMEOUT_MS: '',
    });
    expect(parsed.MODEL_AGENT).toBeUndefined();
    expect(parsed.MODEL_CHECK).toBeUndefined();
    expect(parsed.VOICE_TIMEOUT_MS).toBe(8_000);
  });

  it('still rejects an empty required setting', () => {
    expect(() => readLlmEnv({ ...env, MODEL_ANSWER: '' })).toThrow(/MODEL_ANSWER/);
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
