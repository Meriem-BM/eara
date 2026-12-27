import type {
  BriefingFacts,
  Connection,
  ConversationInput,
  Findings,
  InboundMessage,
  IngestResult,
  MeetingContext,
  MeetingContextInput,
  MeetingParticipant,
  MeetingRecap,
  MemoryCitation,
  MessageRef,
  Person,
  PersonalExport,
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
import { assertMember } from './common/members.ts';
import { type Correction, correct } from './consolidation/correct.ts';
import { type DeleteResult, deleteThread } from './consolidation/forgetting/conversation.ts';
import {
  type ExpiryResult,
  eraseRemovedMember,
  expireConversations,
} from './consolidation/forgetting/expiry.ts';
import {
  dropMessage,
  type ForgetPreview,
  type ForgetRequest,
  type ForgetResult,
  forget,
  previewForget,
} from './consolidation/forgetting/forget.ts';
import {
  type MergePair,
  type MergePreview,
  type MergeRequest,
  merge,
  previewMerge,
  previewSplit,
  split,
} from './consolidation/merging.ts';
import { type ShareResult, shareCompanyKnowledge } from './consolidation/sharing.ts';
import type { EditDeps, ReadDeps, WriteDeps } from './deps.ts';
import { type LinkRequest, linkChannel } from './ingestion/inbox/link.ts';
import {
  bufferMessage,
  drainThread,
  replaceMessages,
  sentMessages,
} from './ingestion/inbox/messages.ts';
import { ingestConversation, ingestTranscript } from './ingestion/ingest.ts';
import { type BriefingQuery, briefingFacts } from './retrieval/briefings.ts';
import { cite } from './retrieval/citations.ts';
import { personalExport } from './retrieval/export.ts';
import { meetingContext, meetingRecap } from './retrieval/meetings.ts';
import { projectState } from './retrieval/projects.ts';
import {
  listRecords,
  type RecordListFilter,
  recordCounts,
  recordHistory,
} from './retrieval/records.ts';
import { find, searchReceipts } from './retrieval/search/search.ts';

/** Remembering and forgetting conversations. */
export interface MemoryWriter {
  ingestTranscript(scope: Scope, transcript: TranscriptInput): Promise<IngestResult>;
  /** Messages from a chat or an email, added to their thread if it exists. */
  ingestConversation(scope: Scope, input: ConversationInput): Promise<IngestResult>;
  deleteThread(scope: Scope, threadId: string): Promise<DeleteResult>;
  /** Links a chat or an address to the member's workspace. */
  linkChannel(scope: Scope, request: LinkRequest): Promise<{ connectionId: string }>;
  /** Keeps a message from a linked chat or address until its thread is ready. */
  bufferMessage(connection: Connection, message: InboundMessage): Promise<'buffered' | 'duplicate'>;
  /** What this member sent on a thread. Messages already read into memory stay for a week. */
  sentMessages(scope: Scope, threadExternalId: string): Promise<InboundMessage[]>;
  /** Keeps a message in the place of earlier ones on its thread, named by their external ids. */
  replaceMessages(
    connection: Connection,
    message: InboundMessage,
    earlier: readonly string[],
  ): Promise<void>;
  /** Turns a ready thread's waiting messages into memory. */
  drainThread(target: ReadyThread): Promise<{ processed: number }>;
  /** Shares what the company already knows with someone who just joined. */
  shareCompanyKnowledge(workspaceId: string, personId: string): Promise<ShareResult>;
  /** Erases the words of conversations from before then, for a company that keeps them for a time. */
  expireConversations(workspaceId: string, before: Date): Promise<ExpiryResult>;
  /** Erases what only someone removed before then could see. False when there is nothing to do. */
  eraseRemovedMember(workspaceId: string, personId: string, before: Date): Promise<boolean>;
}

/**
 * What a person asks Eara to correct, forget or merge. It is refused as forbidden when it isn't
 * theirs to change, and as not_found when they can't see it.
 */
export interface MemoryEditor {
  correct(scope: Scope, correction: Correction): Promise<RecordView[]>;
  /** What `forget` would take away, or why it can't. */
  previewForget(scope: Scope, request: ForgetRequest): Promise<ForgetPreview>;
  /** Erases the words too, wherever they were kept. This can't be undone. */
  forget(scope: Scope, request: ForgetRequest): Promise<ForgetResult>;
  /** Which two people or topics the owner means, or why they can't be merged. */
  previewMerge(scope: Scope, request: MergeRequest): Promise<MergePreview>;
  /** Makes them one. A person then sees what their duplicate was part of. */
  merge(scope: Scope, pair: MergePair): Promise<void>;
  previewSplit(scope: Scope, request: MergeRequest): Promise<MergePreview>;
  /** Undoes a merge. */
  split(scope: Scope, pair: MergePair): Promise<void>;
  /** Keeps a message that is still waiting from becoming memory. */
  dropMessage(scope: Scope, message: MessageRef): Promise<void>;
}

/** Asking and browsing. It has no system store, so it only ever sees what the asker can see. */
export interface MemoryReader {
  /** What a search finds, and where the best match was said. For live voice. */
  find(scope: Scope, plan: QueryPlan): Promise<Findings>;
  listRecords(scope: Scope, filter: RecordListFilter): Promise<RecordView[]>;
  /** How much the asker can see. A promise is late when it was due before `today`. */
  recordCounts(scope: Scope, today: Date): Promise<RecordCounts>;
  recordHistory(scope: Scope, recordId: string): Promise<RecordHistory>;
  /** What a meeting is likely to be about, read when the bot joins. Use a room scope. */
  meetingContext(scope: Scope, input: MeetingContextInput): Promise<MeetingContext>;
  /** What came out of a meeting: its decisions, promises and changes. */
  meetingRecap(scope: Scope, threadId: string): Promise<MeetingRecap>;
  /** Who each person in a meeting is, or null when we can't tell. */
  matchParticipants(
    scope: Scope,
    participants: readonly MeetingParticipant[],
  ): Promise<(string | null)[]>;
  /** Who each email address belongs to, or null. For email, where anyone can type any name. */
  findPeopleByEmail(scope: Scope, emails: readonly string[]): Promise<(string | null)[]>;
  /** The asker. Refused when they aren't a member, who is someone who can sign in. */
  member(scope: Scope): Promise<Person>;
  /** What a search finds, as items the agent can cite. */
  search(scope: Scope, plan: QueryPlan, asOf?: Date): Promise<Receipt[]>;
  /** The quotes that are right and that the asker can see. The others are dropped. */
  cite(
    scope: Scope,
    cited: readonly { receipt: Receipt; quote: string }[],
  ): Promise<MemoryCitation[]>;
  /** Where a project stands, now or at `asOf`. */
  projectState(scope: Scope, projectName: string, asOf?: Date): Promise<ProjectState>;
  /** What a daily briefing says: promises due, decisions that changed and open conflicts. */
  briefingFacts(scope: Scope, query: BriefingQuery): Promise<BriefingFacts>;
  /** What only this person sees and what they said to others, even after they leave. */
  personalExport(scope: Scope): Promise<PersonalExport>;
}

export function createMemoryWriter(deps: WriteDeps): MemoryWriter {
  return {
    ingestTranscript: (scope, transcript) => ingestTranscript(deps, scope, transcript),
    ingestConversation: (scope, input) => ingestConversation(deps, scope, input),
    deleteThread: (scope, threadId) => deleteThread(deps, scope, threadId),
    linkChannel: (scope, request) => linkChannel(deps, scope, request),
    bufferMessage: (connection, message) => bufferMessage(deps, connection, message),
    sentMessages: (scope, threadExternalId) => sentMessages(deps, scope, threadExternalId),
    replaceMessages: (connection, message, earlier) =>
      replaceMessages(deps, connection, message, earlier),
    drainThread: (target) => drainThread(deps, target),
    shareCompanyKnowledge: (workspaceId, personId) =>
      shareCompanyKnowledge(deps, workspaceId, personId),
    expireConversations: (workspaceId, before) => expireConversations(deps, workspaceId, before),
    eraseRemovedMember: (workspaceId, personId, before) =>
      eraseRemovedMember(deps, workspaceId, personId, before),
  };
}

export function createMemoryEditor(deps: EditDeps): MemoryEditor {
  return {
    correct: (scope, correction) => correct(deps, scope, correction),
    previewForget: (scope, request) => previewForget(deps, scope, request),
    forget: (scope, request) => forget(deps, scope, request),
    previewMerge: (scope, request) => previewMerge(deps, scope, request),
    merge: (scope, pair) => merge(deps, scope, pair),
    previewSplit: (scope, request) => previewSplit(deps, scope, request),
    split: (scope, pair) => split(deps, scope, pair),
    dropMessage: (scope, message) => dropMessage(deps, scope, message),
  };
}

export function createMemoryReader(deps: ReadDeps): MemoryReader {
  return {
    find: (scope, plan) => find(deps, scope, plan),
    listRecords: (scope, filter) => listRecords(deps, scope, filter),
    recordCounts: (scope, today) => recordCounts(deps, scope, today),
    recordHistory: (scope, recordId) => recordHistory(deps, scope, recordId),
    meetingContext: (scope, input) => meetingContext(deps, scope, input),
    meetingRecap: (scope, threadId) => meetingRecap(deps, scope, threadId),
    matchParticipants: (scope, participants) =>
      deps.scopedStore.withScope(scope, (tx) => tx.matchParticipants(participants)),
    findPeopleByEmail: (scope, emails) =>
      deps.scopedStore.withScope(scope, (tx) => tx.findPeopleByEmail(emails)),
    member: (scope) => assertMember(deps, scope),
    search: (scope, plan, asOf) => searchReceipts(deps, scope, plan, asOf),
    cite: (scope, cited) => cite(deps, scope, cited),
    projectState: (scope, projectName, asOf) => projectState(deps, scope, projectName, asOf),
    briefingFacts: (scope, query) => briefingFacts(deps, scope, query),
    personalExport: (scope) => personalExport(deps, scope),
  };
}
