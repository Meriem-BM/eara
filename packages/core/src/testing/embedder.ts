import { EMBEDDING_DIMS, type Embedder } from '../ports/models/embedder.ts';

/**
 * Bag-of-words embedding: each lowercased word is hashed (FNV-1a) into one of 768
 * buckets, then the vector is L2-normalised. Texts sharing words get a positive
 * cosine similarity, so retrieval tests behave plausibly without a model.
 */
export function fakeEmbedder(): Embedder {
  return {
    version: 'embed@fake',
    dims: EMBEDDING_DIMS,
    embed: async (texts) => texts.map(embedText),
  };
}

function embedText(text: string): Float32Array {
  const vector = new Float32Array(EMBEDDING_DIMS);
  for (const word of text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []) {
    const bucket = fnv1a(word) % EMBEDDING_DIMS;
    vector[bucket] = (vector[bucket] ?? 0) + 1;
  }
  const norm = Math.hypot(...vector);
  return norm === 0 ? vector : vector.map((value) => value / norm);
}

function fnv1a(text: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}
