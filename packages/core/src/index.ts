// @eara/core: the shared language of Eara. Types and interfaces only, no I/O.
//
//   domain/     the business model: who said what where, and what the team remembers
//   contracts/  what crosses the system's edge: ingest, ask, browse records
//   ports/      interfaces adapters implement (storage, llm, runtime), each with its own types
//
// The system store is deliberately not exported here: import it from
// '@eara/core/system-store' (only the memory write path may). Fakes for tests live in
// tests/support/mocks, outside every package.

// ---- domain --------------------------------------------------------------

export {
  type Assistant,
  type AssistantIdentity,
  AssistantUpdate,
  DEFAULT_ASSISTANT,
  type InterviewState,
  identityOf,
} from './domain/assistant.ts';
export { membersCalled } from './domain/conversation/names.ts';
export { IdentityKind, Person, Role, Scope } from './domain/conversation/people.ts';
export {
  ChannelKind,
  Episode,
  EpisodeMeta,
  Thread,
} from './domain/conversation/threads.ts';
export { EdgeKind, RecordEdge } from './domain/memory/edges.ts';
export { type Entity, EntityKind } from './domain/memory/entities.ts';
export {
  CommitmentState,
  MemoryRecord,
  RecordAttrs,
  RecordKind,
  type RecordWithEmbedding,
} from './domain/memory/records.ts';
export { SensitiveKind } from './domain/memory/sensitive.ts';
export { foldCase, nameKey } from './domain/text.ts';

// ---- contracts -----------------------------------------------------------

export {
  AgentOrigin,
  AgentOutcome,
  type AgentReply,
  type AgentRequest,
  type AgentSurface,
  type ChatContext,
  type ChatLine,
  type ConversationPlace,
  type MeetingAskedIn,
  RecentConversations,
} from './contracts/agent.ts';
export {
  Answer,
  Citation,
  CitationSource,
  type Findings,
  MemoryCitation,
  Receipt,
  type RetrievedItem,
  WebCitation,
} from './contracts/ask.ts';
export {
  CalendarStatus,
  GoogleConnected,
} from './contracts/calendar.ts';
export {
  ChatRef,
  ConversationChannel,
  ConversationInput,
  ConversationMessage,
  ConversationParticipant,
  Handle,
  InboundMessage,
  type MessageRef,
} from './contracts/conversation.ts';
export type { ExportedWords, PersonalExport } from './contracts/export.ts';
export { GithubConnected, GithubStatus } from './contracts/github.ts';
export { IngestResult, TranscriptInput } from './contracts/ingest.ts';
export {
  type DiscordMessageJob,
  JOBS,
  JobKind,
  type JobPayload,
  laneOf,
  type ReplyReactionJob,
  type SlackMessageJob,
  type SlackWelcomeJob,
  type TelegramReplyJob,
} from './contracts/jobs.ts';
export type {
  CallLine,
  CallTranscript,
  GuestCall,
  MeetingContext,
  MeetingContextInput,
  MeetingRecord,
} from './contracts/meeting.ts';
export {
  AssistantView,
  DiscordLink,
  InterviewAnswer,
  InterviewQuestion,
  InterviewStatus,
  InviteByEmail,
  InviteView,
  JoinBody,
  Memberships,
  NewWorkspace,
  TelegramLink,
  WorkspaceCreated,
} from './contracts/onboarding.ts';
export { PersonHere } from './contracts/person-here.ts';
export {
  type BriefingFacts,
  type MeetingRecap,
  type ProjectState,
  RecordCounts,
  type RecordHistory,
  RecordView,
  type SourceView,
} from './contracts/records.ts';
export { SignInReturn, SignInStart } from './contracts/sign-in.ts';
export {
  CHANNEL_NAMES,
  type ChannelName,
  ChannelSetup,
  Members,
  MemberView,
  MyChannels,
  SlackStatus,
} from './contracts/team.ts';

// ---- ports: memory ------------------------------------------------------

export type { ConversationReading } from './ports/memory/reading/conversations.ts';
export type { GraphReading, SourceWithEpisode } from './ports/memory/reading/graph.ts';
export type { MeetingReading, PastMeeting } from './ports/memory/reading/meetings.ts';
export type {
  KnownPerson,
  MeetingParticipant,
  PeopleReading,
} from './ports/memory/reading/people.ts';
export type { PersonalReading } from './ports/memory/reading/personal.ts';
export type {
  AsOf,
  PeopleRef,
  ScoredRecord,
  SearchFilter,
  SearchReading,
  TextQuery,
  VectorQuery,
} from './ports/memory/reading/search.ts';
export type { ScopedStore, ScopedTx } from './ports/memory/reading/store.ts';
export type {
  RecordsBy,
  RecordWithSources,
  SourceLocation,
} from './ports/memory/writing/erasing.ts';
export type { BufferedMessage, InboundRow, NewInboundRow } from './ports/memory/writing/inbox.ts';
export type { NewDoneVersion, NewRecord, NewRecordSource } from './ports/memory/writing/records.ts';
export type { NewEpisode } from './ports/memory/writing/threads.ts';

// ---- ports: agent -------------------------------------------------------

export {
  type AgentCheckpoint,
  type AgentLog,
  type AgentRunEnd,
  type AgentRunStart,
  AgentRunStatus,
  type AgentStepLog,
  type RecentTurn,
  type SavedRun,
} from './ports/agent/log.ts';
export {
  type AgentOperation,
  type AgentOperations,
  type OperationReconcile,
  OperationStatus,
} from './ports/agent/operations.ts';
export type { QuestionCounter, QuestionCounts } from './ports/agent/questions.ts';
export type { ModelUsage } from './ports/agent/usage.ts';

// ---- ports: company -----------------------------------------------------

export type {
  AssistantDirectory,
  AssistantStore,
  BriefingCandidate,
  SenderCompany,
} from './ports/company/assistant.ts';
export type { Invite, InviteStore } from './ports/company/invites.ts';
export type { KeepDays, PrivacyControls } from './ports/company/privacy.ts';
export type {
  Joined,
  MemberDirectory,
  Membership,
  WorkspaceDirectory,
} from './ports/company/signup.ts';
export type { TeamStore } from './ports/company/team.ts';

// ---- ports: channels ----------------------------------------------------

export type {
  Connection,
  ConnectionDirectory,
  InboundQueue,
  ReadyThread,
} from './ports/channels/connections.ts';
export type { EmailSender, OutgoingEmail } from './ports/channels/email.ts';
export type { SlackDirectory, SlackInstall, SlackInstallStore } from './ports/channels/slack.ts';

export type {
  MessageToTeammate,
  Teammate,
  TeammateMessages,
} from './ports/channels/teammates.ts';

// ---- ports: tools -------------------------------------------------------

export type { ToolAccess, ToolConnection, ToolConnectionStore } from './ports/tools/connections.ts';
export {
  AddComment,
  CloseIssue,
  CreateIssue,
  type GithubAnswer,
  GithubChange,
  type GithubChanged,
  type GithubIssue,
  type GithubItem,
  type GithubPart,
  type GithubPlace,
  type GithubReader,
  GithubRepo,
  type GithubSearch,
  type GithubWriter,
} from './ports/tools/github.ts';

// ---- ports: calendar ----------------------------------------------------

export type { CalendarAccount, CalendarAccountStore } from './ports/calendar/accounts.ts';
export type { BookedOccurrence, MeetingBotStore } from './ports/calendar/bots.ts';
export type {
  AttendeeMatch,
  BookedEvent,
  Booking,
  BookResult,
  CalendarBooking,
  CalendarDay,
  CalendarMeeting,
  CalendarReader,
} from './ports/calendar/events.ts';
export type {
  ActiveInvitation,
  MeetingInviteDirectory,
  MeetingInviteStore,
  SavedInvitation,
} from './ports/calendar/invitations.ts';
export type { MeetingJoiner } from './ports/calendar/joining.ts';

// ---- ports: worker ------------------------------------------------------

export type { WebLookupCounter, WebPage, WebSearch } from './ports/web/search.ts';
export type { AgentRunExpiry, ExpiryDirectory, OwedExports } from './ports/worker/expiry.ts';
export type { FailedJobs, Health, HealthStore } from './ports/worker/health.ts';
export type { JobQueue, JobStore, NewJob, OpenJob } from './ports/worker/jobs.ts';

// ---- ports: models ------------------------------------------------------

export { QueryPlan } from './ports/memory/reading/query-plan.ts';
export type {
  Confirmation,
  ConfirmationInput,
  ConfirmationReader,
} from './ports/models/agent/confirmation-reader.ts';
export type { EmailReplyChecker, EmailReplyInput } from './ports/models/agent/email-needs-reply.ts';
export type { InjectionCheck } from './ports/models/agent/injection-check.ts';
export type { AddressChecker, AddressCheckInput } from './ports/models/meeting/address.ts';
export type {
  VoiceAnswer,
  VoiceAnswerer,
  VoiceAnswerInput,
} from './ports/models/meeting/answerer.ts';
export type {
  ContradictionChecker,
  ContradictionCheckInput,
} from './ports/models/meeting/contradictions.ts';
export type {
  FinishedCall,
  FollowUpChoice,
  FollowUpChoiceInput,
  FollowUpChooser,
  FollowUpDraft,
  FollowUpInput,
  FollowUpPlan,
  FollowUpWriter,
} from './ports/models/meeting/follow-up.ts';
export type { RecapInput, RecapWriter, WrittenRecap } from './ports/models/meeting/recap.ts';
export { EMBEDDING_DIMS, type Embedder } from './ports/models/memory/embedder.ts';
export {
  ConversationLine,
  ExtractedRecord,
  ExtractionInput,
  ExtractionOutput,
  type Extractor,
} from './ports/models/memory/extractor.ts';
export { ResolveInput, ResolveOutput, type Resolver } from './ports/models/memory/resolver.ts';
export type { Speaker, SpeechStream } from './ports/models/speech/speaker.ts';
export type {
  LiveTranscriber,
  LiveTranscription,
  Turn,
  TurnEvent,
} from './ports/models/speech/transcriber.ts';

// ---- ports: telemetry ---------------------------------------------------

export type { AgentPlan, RunFinish, RunMetrics } from './ports/telemetry/metrics.ts';
export type { MemorySave } from './ports/telemetry/saves.ts';
export type { LiveMeeting, SpokenAnswer } from './ports/telemetry/spoken.ts';
export type {
  TracedModelStep,
  TracedStateStep,
  TracedStep,
  TracedToolStep,
} from './ports/telemetry/steps.ts';
export type {
  AgentRunTrace,
  ModelCallTrace,
  ModelFailureTrace,
  ReplyFeedback,
  Telemetry,
} from './ports/telemetry/telemetry.ts';

// ---- ports: runtime -----------------------------------------------------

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

// ---- errors --------------------------------------------------------------

export {
  EaraError,
  type ErrorCode,
  isEaraError,
  LimitReached,
  type QuestionLimit,
} from './errors.ts';
