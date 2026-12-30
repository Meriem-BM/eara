import type {
  BriefingFacts,
  CallTranscript,
  Connection,
  ConversationInput,
  Findings,
  GuestCall,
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
import type { Correction } from '../consolidation/types/correction.ts';
import type {
  DeleteResult,
  ExpiryResult,
  ForgetPreview,
  ForgetRequest,
  ForgetResult,
} from '../consolidation/types/forgetting.ts';
import type { MergePair, MergePreview, MergeRequest } from '../consolidation/types/merging.ts';
import type { ShareResult } from '../consolidation/types/sharing.ts';
import type { LinkRequest } from '../ingestion/types/inbox.ts';
import type { BriefingQuery, RecordListFilter } from '../retrieval/types/filters.ts';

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
  /** The asker's latest meetings with someone from outside, newest first. */
  callsWithGuests(scope: Scope): Promise<GuestCall[]>;
  /** What was said in one meeting. Null when they can't see it, or when its words are gone. */
  callTranscript(scope: Scope, threadId: string): Promise<CallTranscript | null>;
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
