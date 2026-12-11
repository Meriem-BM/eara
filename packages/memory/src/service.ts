import type {
  Answer,
  AnswerSurface,
  AskInput,
  IngestResult,
  RecordHistory,
  RecordView,
  Scope,
  TranscriptInput,
} from '@eara/core';
import { type DeleteResult, deleteThread } from './consolidation/deletion/delete-thread.ts';
import type { ReadDeps, WriteDeps } from './deps.ts';
import { ingestTranscript } from './ingestion/ingest-transcript.ts';
import { ask } from './retrieval/ask.ts';
import { listRecords, type RecordListFilter, recordHistory } from './retrieval/records.ts';

/** Remembering and forgetting conversations. */
export interface MemoryWriter {
  ingestTranscript(scope: Scope, transcript: TranscriptInput): Promise<IngestResult>;
  deleteThread(scope: Scope, threadId: string): Promise<DeleteResult>;
}

/** The reader has no system store, so every operation respects the asker's scope. */
export interface MemoryReader {
  ask(scope: Scope, input: AskInput, surface: AnswerSurface): Promise<Answer>;
  listRecords(scope: Scope, filter: RecordListFilter): Promise<RecordView[]>;
  recordHistory(scope: Scope, recordId: string): Promise<RecordHistory>;
}

export function createMemoryWriter(deps: WriteDeps): MemoryWriter {
  return {
    ingestTranscript: (scope, transcript) => ingestTranscript(deps, scope, transcript),
    deleteThread: (scope, threadId) => deleteThread(deps, scope, threadId),
  };
}

export function createMemoryReader(deps: ReadDeps): MemoryReader {
  return {
    ask: (scope, input, surface) => ask(deps, scope, input, surface),
    listRecords: (scope, filter) => listRecords(deps, scope, filter),
    recordHistory: (scope, recordId) => recordHistory(deps, scope, recordId),
  };
}
