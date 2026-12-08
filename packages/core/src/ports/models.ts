import type {
  AnswerInput,
  AnswerOutput,
  ExtractionInput,
  ExtractionOutput,
  QueryPlan,
  ResolveInput,
  ResolveOutput,
} from '../domain/model-io.ts';

export const EMBEDDING_DIMS = 768;

// Every adapter reports `version` (e.g. "extract@v1/<model>"); it is saved on the
// data it produces so old output can be traced and re-run.

export interface Embedder {
  readonly version: string;
  readonly dims: typeof EMBEDDING_DIMS;
  embed(texts: readonly string[]): Promise<Float32Array[]>;
}

export interface Extractor {
  readonly version: string;
  extract(input: ExtractionInput): Promise<ExtractionOutput>;
}

export interface Resolver {
  readonly version: string;
  classify(input: ResolveInput): Promise<ResolveOutput>;
}

export interface QueryPlanner {
  readonly version: string;
  plan(question: string, now: Date): Promise<QueryPlan>;
}

export interface Answerer {
  readonly version: string;
  answer(input: AnswerInput): Promise<AnswerOutput>;
}
