import { EaraError } from '@eara/core';
import { createEmbedder } from '@llm/memory/embedder.ts';
import { captureLogs, embeddingModel } from '@support/mocks/ai-sdk.ts';
import { describe, expect, it } from 'vitest';

const embedderWith = (model: ReturnType<typeof embeddingModel>, logs = captureLogs()) =>
  createEmbedder({
    model,
    modelRef: 'openai:mock-embedding',
    timeoutMs: 5_000,
    prompts: logs.prompts,
  });

describe('createEmbedder', () => {
  it('asks for 768 dimensions and returns one Float32Array per text', async () => {
    const model = embeddingModel(768);
    const vectors = await embedderWith(model).embed(['a', 'bbb']);
    expect(model.doEmbedCalls[0]?.dimensions).toBe(768);
    expect(
      vectors.map((vector) => [vector instanceof Float32Array, vector.length, vector[0]]),
    ).toEqual([
      [true, 768, 1],
      [true, 768, 3],
    ]);
  });

  it('rejects vectors of the wrong size or count', async () => {
    for (const model of [embeddingModel(1536), embeddingModel(768, 1)]) {
      await expect(embedderWith(model).embed(['one'])).rejects.toMatchObject({
        code: 'model_output_invalid',
      });
      await expect(embedderWith(model).embed(['one'])).rejects.toBeInstanceOf(EaraError);
    }
  });

  it('embeds the start of a text too long for the model', async () => {
    const model = embeddingModel(768);
    await embedderWith(model).embed([`${'a'.repeat(7_999)}🎉${'b'.repeat(90_000)}`]);
    expect(model.doEmbedCalls[0]?.values).toEqual(['a'.repeat(7_999)]);
  });

  it('makes no call for no texts', async () => {
    const model = embeddingModel(768);
    expect(await embedderWith(model).embed([])).toEqual([]);
    expect(model.doEmbedCalls).toHaveLength(0);
  });

  it('logs tokens per call', async () => {
    const logs = captureLogs();
    await embedderWith(embeddingModel(768), logs).embed(['one', 'two']);
    expect(logs.entries).toMatchObject([{ task: 'embed', inputTokens: 20, outputTokens: 0 }]);
  });
});
