import { assertMember } from './common/members.ts';
import { correct } from './consolidation/correct.ts';
import { deleteThread } from './consolidation/forgetting/conversation.ts';
import { eraseRemovedMember, expireConversations } from './consolidation/forgetting/expiry.ts';
import { dropMessage, forget, previewForget } from './consolidation/forgetting/forget.ts';
import { merge, previewMerge, previewSplit, split } from './consolidation/merging.ts';
import { shareCompanyKnowledge } from './consolidation/sharing.ts';
import type { EditDeps, ReadDeps, WriteDeps } from './deps.ts';
import { drainThread } from './ingestion/inbox/drain.ts';
import { linkChannel } from './ingestion/inbox/link.ts';
import { bufferMessage, replaceMessages, sentMessages } from './ingestion/inbox/messages.ts';
import { ingestConversation, ingestTranscript } from './ingestion/ingest.ts';
import { briefingFacts } from './retrieval/briefings.ts';
import { callsWithGuests, callTranscript } from './retrieval/calls.ts';
import { cite } from './retrieval/citations.ts';
import { personalExport } from './retrieval/export.ts';
import { meetingContext, meetingRecap } from './retrieval/meetings.ts';
import { projectState } from './retrieval/projects.ts';
import { listRecords, recordCounts, recordHistory } from './retrieval/records.ts';
import { find, searchReceipts } from './retrieval/search/search.ts';
import type { MemoryEditor, MemoryReader, MemoryWriter } from './types/service.ts';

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
    callsWithGuests: (scope) => callsWithGuests(deps, scope),
    callTranscript: (scope, threadId) => callTranscript(deps, scope, threadId),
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
