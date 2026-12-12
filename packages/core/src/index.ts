// @eara/core: the shared language of Eara. Types and interfaces only, no I/O.
//
//   domain/     the business model: who said what where, and what the team remembers
//   contracts/  what crosses the system's edge: ingest, ask, browse records
//   ports/      interfaces adapters implement (storage, llm, runtime), each with its own types
//
// The system store is deliberately not exported here: import it from
// '@eara/core/system-store' (only the memory write path may). Fakes for tests live in
// tests/support/mocks, outside every package.

// ---- contracts -----------------------------------------------------------
export {
  Answer,
  type AnswerSurface,
  AskInput,
  Citation,
  CitationSource,
} from './contracts/ask.ts';
export {
  ConversationChannel,
  ConversationInput,
  ConversationMessage,
  ConversationParticipant,
  Handle,
  InboundMessage,
} from './contracts/conversation.ts';
export type { Findings } from './contracts/find.ts';
export { IngestResult, TranscriptInput } from './contracts/ingest.ts';
export type { MeetingContext, MeetingContextInput, MeetingRecord } from './contracts/meeting.ts';
export { RecordHistory, RecordView, SourceView } from './contracts/records.ts';

// ---- domain --------------------------------------------------------------
export { IdentityKind, Person, Scope } from './domain/conversation/people.ts';
export {
  ChannelKind,
  Episode,
  EpisodeMeta,
  EpisodeTurn,
  Thread,
} from './domain/conversation/threads.ts';
export { EdgeKind, RecordEdge } from './domain/memory/edges.ts';
export { Entity, EntityKind } from './domain/memory/entities.ts';
export {
  CommitmentState,
  MemoryRecord,
  RecordAttrs,
  RecordKind,
  RecordSource,
} from './domain/memory/records.ts';

// ---- errors --------------------------------------------------------------
export { EaraError, ERROR_CODES, type ErrorCode, isEaraError } from './errors.ts';
export type { AddressChecker, AddressCheckInput } from './ports/models/address-checker.ts';
// ---- ports: models -------------------------------------------------------
export {
  type Answerer,
  AnswerInput,
  AnswerOutput,
  RetrievedItem,
} from './ports/models/answerer.ts';
export type {
  Contradiction,
  ContradictionChecker,
  ContradictionCheckInput,
} from './ports/models/contradiction-checker.ts';
export { EMBEDDING_DIMS, type Embedder } from './ports/models/embedder.ts';
export {
  ConversationLine,
  ExtractedEntity,
  ExtractedRecord,
  ExtractionInput,
  ExtractionOutput,
  type Extractor,
} from './ports/models/extractor.ts';
export type {
  LiveTranscriber,
  LiveTranscription,
  Turn,
  TurnEvent,
} from './ports/models/live-transcriber.ts';
export { QueryPlan, type QueryPlanner } from './ports/models/planner.ts';
export { ResolveInput, ResolveOutput, type Resolver } from './ports/models/resolver.ts';
export type { Speaker, SpeechStream } from './ports/models/speaker.ts';
export type { VoiceAnswerer, VoiceAnswerInput } from './ports/models/voice-answerer.ts';
// ---- ports: runtime and stores -------------------------------------------
export type { Clock, Ids } from './ports/runtime.ts';
export type {
  Connection,
  ConnectionDirectory,
  InboundQueue,
  ReadyThread,
} from './ports/stores/connections.ts';
export type { MemberDirectory } from './ports/stores/members.ts';
export type {
  AnswerLog,
  AsOf,
  EdgeQuery,
  EntityNameQuery,
  MeetingParticipant,
  MeetingRecordsQuery,
  PeopleQuery,
  RecordListQuery,
  RecordWithEmbedding,
  ScoredEpisode,
  ScoredRecord,
  SourceWithEpisode,
  TextQuery,
  ThreadTitleQuery,
  VectorQuery,
} from './ports/stores/scoped-queries.ts';
export type { ScopedStore, ScopedTx } from './ports/stores/scoped-store.ts';
export type {
  CandidateQuery,
  EntityMatch,
  InboundOutcome,
  InboundRow,
  NewConnection,
  NewContact,
  NewDoneVersion,
  NewEdge,
  NewEntity,
  NewEpisode,
  NewIdentity,
  NewInboundRow,
  NewPersonIdentity,
  NewRecord,
  NewRecordSource,
  NewThread,
  PersonMatch,
  RecordWithSources,
  SourceLocation,
} from './ports/stores/system-commands.ts';
