// @eara/core: the shared language of Eara. Types and interfaces only, no I/O.
//
//   domain/     the business model: who said what where, and what the team remembers
//   contracts/  what crosses the system's edge: ingest, ask, browse records
//   ports/      interfaces adapters implement (storage, llm, runtime), each with its own types
//
// The system store is deliberately not exported here: import it from
// '@eara/core/system-store' (only the memory write path may). Fakes for tests live in
// tests/support/mocks, outside every package.

// ---- ports: runtime and stores -------------------------------------------
export type {
  ChatMessage,
  ChatModel,
  Clock,
  Ids,
  StepInput,
  StepOutput,
  ToolCall,
  ToolResult,
  ToolSpec,
} from '@eara/runtime';
// ---- contracts -----------------------------------------------------------
export {
  AgentOrigin,
  AgentOutcome,
  AgentReply,
  type AgentRequest,
  type AgentSurface,
  type ChatContext,
  type ChatLine,
  type ConversationPlace,
} from './contracts/agent.ts';
export {
  Answer,
  type AnswerSurface,
  AskInput,
  Citation,
  CitationSource,
} from './contracts/ask.ts';
export {
  CalendarStatus,
  GoogleConnect,
  GoogleConnected,
  GoogleStart,
} from './contracts/calendar.ts';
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
export {
  type DiscordMessageJob,
  JOBS,
  JobKind,
  type JobPayload,
  type ReplyReactionJob,
  type SlackMessageJob,
  type TelegramReplyJob,
} from './contracts/jobs.ts';
export type { MeetingContext, MeetingContextInput, MeetingRecord } from './contracts/meeting.ts';
export {
  AssistantView,
  DiscordLink,
  InterviewAnswer,
  InterviewStatus,
  InviteView,
  JoinBody,
  Memberships,
  NewWorkspace,
  TelegramLink,
  WorkspaceCreated,
} from './contracts/onboarding.ts';
export { Receipt } from './contracts/receipt.ts';
export {
  type BriefingFacts,
  ProjectState,
  RecordCounts,
  RecordHistory,
  RecordView,
  SourceView,
} from './contracts/records.ts';
export {
  CHANNEL_NAMES,
  type ChannelName,
  ChannelSetup,
  Members,
  MemberView,
  MyChannels,
  SlackStatus,
} from './contracts/team.ts';
// ---- domain --------------------------------------------------------------
export {
  type Assistant,
  type AssistantIdentity,
  AssistantProfile,
  AssistantUpdate,
  DEFAULT_ASSISTANT,
  type InterviewState,
  identityOf,
} from './domain/assistant/profile.ts';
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
export { SensitiveKind } from './domain/memory/sensitive.ts';
export { foldCase, nameKey } from './domain/text.ts';
// ---- errors --------------------------------------------------------------
export { EaraError, ERROR_CODES, type ErrorCode, isEaraError } from './errors.ts';
export type {
  AttendeeMatch,
  BookedEvent,
  Booking,
  BookResult,
  CalendarBooking,
  CalendarDay,
  CalendarMeeting,
  CalendarReader,
} from './ports/calendar.ts';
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
export type { EmailAskChecker, EmailAskInput } from './ports/models/email-ask-checker.ts';
export { EMBEDDING_DIMS, type Embedder } from './ports/models/embedder.ts';
export {
  ConversationLine,
  ExtractedEntity,
  ExtractedRecord,
  ExtractionInput,
  ExtractionOutput,
  type Extractor,
} from './ports/models/extractor.ts';
export type { InstructionCheck } from './ports/models/instruction-check.ts';
export type {
  LiveTranscriber,
  LiveTranscription,
  Turn,
  TurnEvent,
} from './ports/models/live-transcriber.ts';
export { QueryPlan, type QueryPlanner } from './ports/models/planner.ts';
export type {
  ReplyReader,
  ReplyReadInput,
  ReplyReading,
} from './ports/models/reply-reader.ts';
export { ResolveInput, ResolveOutput, type Resolver } from './ports/models/resolver.ts';
export type { Speaker, SpeechStream } from './ports/models/speaker.ts';
export type { VoiceAnswerer, VoiceAnswerInput } from './ports/models/voice-answerer.ts';
export type { EmailSender, OutgoingEmail } from './ports/senders/email-sender.ts';
export {
  type AgentCheckpoint,
  type AgentLog,
  type AgentRunEnd,
  type AgentRunStart,
  AgentRunStatus,
  type AgentStepLog,
  type RecentTurn,
  type RecentTurnsQuery,
  type SavedRun,
} from './ports/stores/agent-log.ts';
export {
  type AgentOperation,
  type AgentOperations,
  type OperationProposal,
  type OperationReconcile,
  OperationStatus,
  type StuckOperation,
} from './ports/stores/agent-operations.ts';
export type { AgentRunExpiry } from './ports/stores/agent-run-expiry.ts';
export type {
  AssistantDirectory,
  AssistantStore,
  BriefingCandidate,
  SenderCompany,
} from './ports/stores/assistants.ts';
export type {
  ActiveInvitation,
  BookedOccurrence,
  CalendarAccount,
  CalendarAccountStore,
  MeetingBotStore,
  MeetingInviteDirectory,
  MeetingInviteStore,
  SavedInvitation,
} from './ports/stores/calendar.ts';
export type {
  Connection,
  ConnectionDirectory,
  InboundQueue,
  ReadyThread,
} from './ports/stores/connections.ts';
export type { ClaimedJob, JobClaim, JobQueue, JobStore, NewJob } from './ports/stores/jobs.ts';
export type { MemberDirectory } from './ports/stores/members.ts';
export type {
  AnswerLog,
  AsOf,
  EdgeQuery,
  EntityNameQuery,
  MeetingParticipant,
  MeetingRecordsQuery,
  PeopleQuery,
  PeopleRef,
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
  SlackDirectory,
  SlackInstall,
  SlackInstallStore,
} from './ports/stores/slack.ts';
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
export type { TeamStore } from './ports/stores/team.ts';
export type {
  Invite,
  InviteStore,
  Joined,
  Membership,
  NewCompany,
  WorkspaceDirectory,
} from './ports/stores/workspaces.ts';
export type {
  AgentPlan,
  AgentRunTrace,
  ModelCallTrace,
  ReplyFeedback,
  RunFinish,
  RunMetrics,
  Telemetry,
  TracedModelStep,
  TracedStateStep,
  TracedStep,
  TracedToolStep,
} from './ports/telemetry.ts';
