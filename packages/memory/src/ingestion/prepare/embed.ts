import { EaraError, type Embedder } from '@eara/core';

/** One batch call; a reply with the wrong number of vectors is model junk, not a bug. */
export async function embedAll(
  embedder: Embedder,
  texts: readonly string[],
): Promise<Float32Array[]> {
  if (texts.length === 0) return [];
  const vectors = await embedder.embed(texts);
  if (
    vectors.length !== texts.length ||
    vectors.some((vector) => vector.length !== embedder.dims)
  ) {
    throw new EaraError(
      'model_output_invalid',
      'embedder returned the wrong number or size of vectors',
    );
  }
  return vectors;
}
