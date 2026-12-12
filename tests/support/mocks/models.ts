import {
  type Answerer,
  type AnswerInput,
  type AnswerOutput,
  EMBEDDING_DIMS,
  type Embedder,
  type ExtractionInput,
  type ExtractionOutput,
  type Extractor,
  type QueryPlan,
  type QueryPlanner,
  type ResolveInput,
  type ResolveOutput,
  type Resolver,
} from '@eara/core';

// Each fake answers through a function the test supplies, typically returning a
// recorded model output for the given input. Outputs are typed, so a fake can
// never return something a real adapter's Zod parse would reject at the type level.

export function fakeExtractor(
  respond: (input: ExtractionInput) => ExtractionOutput,
  version = 'extract@fake',
): Extractor {
  return { version, extract: async (input) => respond(input) };
}

export function fakeResolver(
  respond: (input: ResolveInput) => ResolveOutput,
  version = 'resolve@fake',
): Resolver {
  return { version, classify: async (input) => respond(input) };
}

export function fakeQueryPlanner(
  respond: (question: string, now: Date) => QueryPlan,
  version = 'plan@fake',
): QueryPlanner {
  return { version, plan: async (question, now) => respond(question, now) };
}

export function fakeAnswerer(
  respond: (input: AnswerInput) => AnswerOutput,
  version = 'answer@fake',
): Answerer {
  return { version, answer: async (input) => respond(input) };
}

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

/** A search plan with nothing set but the search words; a test overrides what it needs. */
export const plan = (searchText: string, overrides: Partial<QueryPlan> = {}): QueryPlan => ({
  searchText,
  entities: [],
  people: [],
  conversations: [],
  kinds: [],
  timeRef: {},
  wantsHistory: false,
  wantsWording: false,
  ...overrides,
});
