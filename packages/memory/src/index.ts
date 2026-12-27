export type { Correction } from './consolidation/correct.ts';
export type { DeleteResult } from './consolidation/forgetting/conversation.ts';
export type { ExpiryResult } from './consolidation/forgetting/expiry.ts';
export type {
  ForgetPreview,
  ForgetRequest,
  ForgetResult,
} from './consolidation/forgetting/forget.ts';
export type { MergePair, MergePreview, MergeRequest } from './consolidation/merging.ts';
export type { ShareResult } from './consolidation/sharing.ts';
export type { EditDeps, ReadDeps, WriteDeps } from './deps.ts';
export type { LinkRequest } from './ingestion/inbox/link.ts';
export type { RecordListFilter } from './retrieval/records.ts';
export { namesIn, planFromWords } from './retrieval/search/spoken.ts';
export {
  createMemoryEditor,
  createMemoryReader,
  createMemoryWriter,
  type MemoryEditor,
  type MemoryReader,
  type MemoryWriter,
} from './service.ts';
