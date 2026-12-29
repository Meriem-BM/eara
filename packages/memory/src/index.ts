export type { Correction } from './consolidation/types/correction.ts';
export type {
  DeleteResult,
  ExpiryResult,
  ForgetPreview,
  ForgetRequest,
  ForgetResult,
} from './consolidation/types/forgetting.ts';
export type { MergePair, MergePreview, MergeRequest } from './consolidation/types/merging.ts';
export type { ShareResult } from './consolidation/types/sharing.ts';
export type { EditDeps, ReadDeps, WriteDeps } from './deps.ts';
export type { LinkRequest } from './ingestion/types/inbox.ts';
export { namesIn, planFromWords } from './retrieval/search/spoken.ts';
export type { RecordListFilter } from './retrieval/types/filters.ts';
export { createMemoryEditor, createMemoryReader, createMemoryWriter } from './service.ts';
export type { MemoryEditor, MemoryReader, MemoryWriter } from './types/service.ts';
