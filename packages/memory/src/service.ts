import type {
  Answer,
  AnswerSurface,
  AskInput,
  BriefingFacts,
  Citation,
  Connection,
  ConversationInput,
  Findings,
  InboundMessage,
  IngestResult,
  MeetingContext,
  MeetingContextInput,
  MeetingParticipant,
  Person,
  ProjectState,
  QueryPlan,
  ReadyThread,
  Receipt,
  RecordCounts,
  RecordHistory,
  RecordView,
  Scope,
  TranscriptInput,
} from '@eara/core';
import { type DeleteResult, deleteThread } from './consolidation/deletion/delete-thread.ts';
import {
  type ShareResult,
  shareCompanyKnowledge,
} from './consolidation/sharing/share-company-knowledge.ts';
import type { ReadDeps, WriteDeps } from './deps.ts';
import { bufferMessage } from './ingestion/inbox/buffer.ts';
import { drainThread } from './ingestion/inbox/drain.ts';
import { type LinkRequest, linkChannel } from './ingestion/inbox/link.ts';
import { ingestConversation, ingestTranscript } from './ingestion/ingest.ts';
import { ask, findMember } from './retrieval/ask.ts';
import { type BriefingQuery, briefingFacts } from './retrieval/briefing.ts';
import { find } from './retrieval/find.ts';
import { meetingContext } from './retrieval/meeting-context.ts';
import { projectState } from './retrieval/project-state.ts';
import { cite, searchReceipts } from './retrieval/receipts.ts';
import {
  listRecords,
  type RecordListFilter,
  recordCounts,
  recordHistory,
} from './retrieval/records.ts';

/** Remembering and forgetting conversations. */
export interface MemoryWriter {
  ingestTranscript(scope: Scope, transcript: TranscriptInput): Promise<IngestResult>;
  /** A chat or an email thread; a thread that exists grows by these messages. */
  ingestConversation(scope: Scope, input: ConversationInput): Promise<IngestResult>;
  deleteThread(scope: Scope, threadId: string): Promise<DeleteResult>;
  /** Links a chat or an address to the member's workspace. */
  linkChannel(scope: Scope, request: LinkRequest): Promise<{ connectionId: string }>;
  /** Keeps a message from a linked chat or address until its thread is ready. */
  bufferMessage(connection: Connection, message: InboundMessage): Promise<'buffered' | 'duplicate'>;
  /** Turns a ready thread's waiting messages into memory. */
  drainThread(target: ReadyThread): Promise<{ processed: number }>;
  /** Someone joined: company knowledge written before they did is shared with them. */
  shareCompanyKnowledge(workspaceId: string, personId: string): Promise<ShareResult>;
}

/** The reader has no system store, so every operation respects the asker's scope. */
export interface MemoryReader {
  ask(scope: Scope, input: AskInput, surface: AnswerSurface): Promise<Answer>;
  /** What ask would answer from, without writing the answer: for live voice. */
  find(scope: Scope, input: AskInput): Promise<Findings>;
  listRecords(scope: Scope, filter: RecordListFilter): Promise<RecordView[]>;
  /** Counts of what the asker can see; a promise is late when due before `today`. */
  recordCounts(scope: Scope, today: Date): Promise<RecordCounts>;
  recordHistory(scope: Scope, recordId: string): Promise<RecordHistory>;
  /** What a live meeting keeps at hand, read once when the bot joins (use a room scope). */
  meetingContext(scope: Scope, input: MeetingContextInput): Promise<MeetingContext>;
  /** Who each participant is (null when unknown or ambiguous), in the joiner's scope. */
  matchParticipants(
    scope: Scope,
    participants: readonly MeetingParticipant[],
  ): Promise<(string | null)[]>;
  /** The asker, who must be a workspace member (someone who can log in). */
  member(scope: Scope): Promise<Person>;
  /** Search with a plan the caller wrote (no planner call), as receipts the caller may cite. */
  search(scope: Scope, plan: QueryPlan, asOf?: Date): Promise<Receipt[]>;
  /** The cited quotes that check out, read again in this scope; the rest are dropped. */
  cite(scope: Scope, cited: readonly { receipt: Receipt; quote: string }[]): Promise<Citation[]>;
  /** A project's current records, open commitments and unresolved contradictions (at `asOf`). */
  projectState(scope: Scope, projectName: string, asOf?: Date): Promise<ProjectState>;
  /** Promises due, decisions replaced and open conflicts: what a daily briefing says. */
  briefingFacts(scope: Scope, query: BriefingQuery): Promise<BriefingFacts>;
}

export function createMemoryWriter(deps: WriteDeps): MemoryWriter {
  return {
    ingestTranscript: (scope, transcript) => ingestTranscript(deps, scope, transcript),
    ingestConversation: (scope, input) => ingestConversation(deps, scope, input),
    deleteThread: (scope, threadId) => deleteThread(deps, scope, threadId),
    linkChannel: (scope, request) => linkChannel(deps, scope, request),
    bufferMessage: (connection, message) => bufferMessage(deps, connection, message),
    drainThread: (target) => drainThread(deps, target),
    shareCompanyKnowledge: (workspaceId, personId) =>
      shareCompanyKnowledge(deps, workspaceId, personId),
  };
}

export function createMemoryReader(deps: ReadDeps): MemoryReader {
  return {
    ask: (scope, input, surface) => ask(deps, scope, input, surface),
    find: (scope, input) => find(deps, scope, input),
    listRecords: (scope, filter) => listRecords(deps, scope, filter),
    recordCounts: (scope, today) => recordCounts(deps, scope, today),
    recordHistory: (scope, recordId) => recordHistory(deps, scope, recordId),
    meetingContext: (scope, input) => meetingContext(deps, scope, input),
    matchParticipants: (scope, participants) =>
      deps.scopedStore.withScope(scope, (tx) => tx.matchParticipants(participants)),
    member: (scope) => findMember(deps, scope),
    search: (scope, plan, asOf) => searchReceipts(deps, scope, plan, asOf),
    cite: (scope, cited) => cite(deps, scope, cited),
    projectState: (scope, projectName, asOf) => projectState(deps, scope, projectName, asOf),
    briefingFacts: (scope, query) => briefingFacts(deps, scope, query),
  };
}
