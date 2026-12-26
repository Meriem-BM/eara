import { EaraError, EMBEDDING_DIMS, type Embedder } from '@eara/core';
import type { Prompts } from '@eara/prompts';
import { type EmbeddingModel, embedMany, InvalidResponseDataError } from 'ai';

/**
 * The models refuse a text over about 8,000 tokens, and a token can be a single character.
 * The rest of a longer text is still found by its words.
 */
const MAX_CHARS = 8_000;

interface EmbedderOptions {
  model: EmbeddingModel;
  modelRef: string;
  timeoutMs: number;
  prompts: Prompts;
}

/** Turns texts into vectors. The model must be able to give vectors of EMBEDDING_DIMS numbers. */
export function createEmbedder({ model, modelRef, timeoutMs, prompts }: EmbedderOptions): Embedder {
  const embedAll = (texts: readonly string[]) =>
    prompts.withRetries({ task: 'embed', modelRef, timeoutMs }, (abortSignal) =>
      embedMany({
        model,
        values: texts.map(startOf),
        dimensions: EMBEDDING_DIMS,
        maxRetries: 0,
        abortSignal,
      }).catch((error: unknown) => {
        if (!InvalidResponseDataError.isInstance(error)) throw error;
        throw new EaraError('model_output_invalid', 'embed: invalid reply from the model');
      }),
    );

  return {
    version: `embed/${modelRef}@${EMBEDDING_DIMS}`,
    dims: EMBEDDING_DIMS,

    embed: async (texts) => {
      if (texts.length === 0) return [];

      const startedAt = performance.now();
      const { embeddings, usage } = await embedAll(texts);
      prompts.record({
        task: 'embed',
        model: modelRef,
        inputTokens: usage.tokens,
        cachedInputTokens: 0,
        outputTokens: 0,
        startedAt,
      });

      const rightSize = embeddings.every((vector) => vector.length === EMBEDDING_DIMS);
      if (embeddings.length !== texts.length || !rightSize) {
        throw new EaraError('model_output_invalid', 'embed: wrong number or size of vectors');
      }
      return embeddings.map((vector) => Float32Array.from(vector));
    },
  };
}

/** Never ends on half an emoji. */
const startOf = (text: string) => text.slice(0, MAX_CHARS).replace(/[\uD800-\uDBFF]$/, '');
