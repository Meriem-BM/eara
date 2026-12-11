import { EaraError, EMBEDDING_DIMS, type Embedder } from '@eara/core';
import { type EmbeddingModel, embedMany, InvalidResponseDataError } from 'ai';
import { withRetries } from '../../runtime/retry.ts';
import { recordCall, type Telemetry } from '../../runtime/telemetry.ts';

export interface EmbedderOptions {
  model: EmbeddingModel;
  modelRef: string;
  timeoutMs: number;
  telemetry: Telemetry;
}

/** The model must support reduced dimensions: storage columns are halfvec(768). */
export function createEmbedder(options: EmbedderOptions): Embedder {
  return {
    version: `embed/${options.modelRef}@${EMBEDDING_DIMS}`,
    dims: EMBEDDING_DIMS,
    embed: async (texts) => {
      if (texts.length === 0) return [];
      const startedAt = performance.now();
      let result: Awaited<ReturnType<typeof embedMany>>;
      try {
        result = await withRetries(options, (abortSignal) =>
          embedMany({
            model: options.model,
            values: [...texts],
            dimensions: EMBEDDING_DIMS,
            maxRetries: 0,
            abortSignal,
          }),
        );
      } catch (error) {
        if (InvalidResponseDataError.isInstance(error)) {
          throw new EaraError('model_output_invalid', 'embed: invalid reply from the model');
        }
        throw error;
      }
      const { embeddings, usage } = result;
      recordCall(options.telemetry, {
        task: 'embed',
        model: options.modelRef,
        inputTokens: usage.tokens,
        cachedInputTokens: 0,
        outputTokens: 0,
        startedAt,
      });
      if (
        embeddings.length !== texts.length ||
        embeddings.some((e) => e.length !== EMBEDDING_DIMS)
      ) {
        throw new EaraError('model_output_invalid', 'embed: wrong number or size of vectors');
      }
      return embeddings.map((embedding) => Float32Array.from(embedding));
    },
  };
}
