export { Answer, AskInput, Citation } from './domain/answer.ts';
export {
  ChannelKind,
  Episode,
  EpisodeMeta,
  EpisodeTurn,
  Person,
  Scope,
  Thread,
} from './domain/conversation.ts';
export { IngestResult, TranscriptInput } from './domain/ingest.ts';
export {
  CommitmentState,
  EdgeKind,
  Entity,
  EntityKind,
  MemoryRecord,
  RecordAttrs,
  RecordEdge,
  RecordKind,
  RecordSource,
} from './domain/memory.ts';
export {
  AnswerInput,
  AnswerOutput,
  ExtractedRecord,
  ExtractionInput,
  ExtractionOutput,
  QueryPlan,
  ResolveInput,
  ResolveOutput,
  RetrievedItem,
} from './domain/model-io.ts';
export { EaraError, ERROR_CODES, type ErrorCode, isEaraError } from './errors.ts';
export type { MemoryStore, ScopedTx } from './ports/memory-store.ts';
export {
  type Answerer,
  EMBEDDING_DIMS,
  type Embedder,
  type Extractor,
  type QueryPlanner,
  type Resolver,
} from './ports/models.ts';
export type { Clock, Ids } from './ports/runtime.ts';
