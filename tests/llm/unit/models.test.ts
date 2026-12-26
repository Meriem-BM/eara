import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createModels } from '@llm/models.ts';
import { readLlmEnv } from '@llm/setup/config.ts';
import { requireAgentPrices } from '@llm/setup/prices.ts';
import { loadPrompt } from '@llm/setup/prompts.ts';
import { describe, expect, it } from 'vitest';

const env = {
  OPENAI_API_KEY: 'sk-test-secret',
  MODEL_EXTRACT: 'openai:model-a',
  MODEL_RESOLVE: 'openai:model-b',
  MODEL_AGENT: 'openai:model-e',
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
    expect(() => readLlmEnv({ ...env, MODEL_RESOLVE: undefined, MODEL_AGENT: '' })).toThrow(
      'Missing or invalid env: MODEL_RESOLVE, MODEL_AGENT',
    );
    try {
      readLlmEnv({ ...env, MODEL_EXTRACT: '' });
    } catch (error) {
      expect(String(error)).not.toContain('sk-test-secret');
    }
  });
});

describe('the keys to reach the models', () => {
  const { OPENAI_API_KEY: _, ...noKey } = env;

  it('needs one of the two, and names both when there is none', () => {
    expect(readLlmEnv({ ...noKey, AI_GATEWAY_API_KEY: 'gw-test' }).OPENAI_API_KEY).toBeUndefined();
    expect(() => readLlmEnv(noKey)).toThrow(/AI_GATEWAY_API_KEY or OPENAI_API_KEY/);
  });
});

describe('readLlmEnv with .env.example values', () => {
  it('treats an empty optional setting as not set, as the example file leaves them', () => {
    const parsed = readLlmEnv({
      ...env,
      MODEL_SMALL: '',
      VOICE_TIMEOUT_MS: '',
    });
    expect(parsed.MODEL_SMALL).toBeUndefined();
    expect(parsed.VOICE_TIMEOUT_MS).toBe(8_000);
  });

  it('still rejects an empty required setting', () => {
    expect(() => readLlmEnv({ ...env, MODEL_AGENT: '' })).toThrow(/MODEL_AGENT/);
  });
});

describe("the agent's prices", () => {
  const price = { inputPerMillion: 1, outputPerMillion: 1 };

  it('stops startup, naming each model an agent run pays for that has none', () => {
    expect(() => requireAgentPrices(readLlmEnv(env), { 'openai:model-a': price })).toThrow(
      /openai:model-e, openai:model-b/,
    );
  });

  it('asks for no price of a model the agent does not use', () => {
    const parsed = readLlmEnv({ ...env, MODEL_AGENT: 'openai:x', MODEL_SMALL: 'openai:y' });
    const prices = { 'openai:x': price, 'openai:y': price };
    expect(() => requireAgentPrices(parsed, prices)).not.toThrow();
  });
});

describe('loadPrompt', () => {
  it('loads the shipped prompts', async () => {
    expect(await loadPrompt('extract')).toContain('exact');
    expect(await loadPrompt('resolve')).toContain('supersedes');
    expect(await loadPrompt('query-planning')).toContain('wantsWording');
  });

  it('fails for a missing or empty prompt', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'eara-prompts-'));
    await mkdir(path.join(dir, 'empty'));
    await writeFile(path.join(dir, 'empty', 'v1.md'), '  \n');
    await expect(loadPrompt('missing', dir)).rejects.toThrow(/ENOENT/);
    await expect(loadPrompt('empty', dir)).rejects.toThrow('prompt empty/v1 is empty');
  });
});

describe('createModels', () => {
  it('builds every adapter from config, each reporting its prompt and model', async () => {
    const models = await createModels(readLlmEnv(env), () => {});
    expect({
      embedder: models.embedder.version,
      extractor: models.extractor.version,
      resolver: models.resolver.version,
      planner: models.voicePlanner.version,
      agent: models.agent.version,
    }).toEqual({
      embedder: 'embed/openai:embed-c@768',
      extractor: expect.stringMatching(/^extract@v1-[0-9a-f]{6}\/openai:model-a$/),
      resolver: expect.stringMatching(/^resolve@v1-[0-9a-f]{6}\/openai:model-b$/),
      planner: expect.stringMatching(/^query-planning@v1-[0-9a-f]{6}\/openai:model-b$/),
      agent: expect.stringMatching(/^agent@v1-[0-9a-f]{6}\/openai:model-e$/),
    });
  });
});
