import { EaraError } from '@eara/core';
import { createEmbedder } from '@llm/tasks/embed/embedder.ts';
import { describe, expect, it } from 'vitest';
import { captureLogs, embeddingModel } from '../../../support/mock-models.ts';

const embedderWith = (model: ReturnType<typeof embeddingModel>, logs = captureLogs()) =>
  createEmbedder({
    model,
    modelRef: 'openai:mock-embedding',
    timeoutMs: 5_000,
    telemetry: logs.telemetry,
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
