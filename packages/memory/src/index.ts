export type { DeleteResult } from './consolidation/deletion/delete-thread.ts';
export type { ShareResult } from './consolidation/sharing/share-company-knowledge.ts';
export type { ReadDeps, WriteDeps } from './deps.ts';
export type { LinkRequest } from './ingestion/inbox/link.ts';
export type { RecordListFilter } from './retrieval/records.ts';
export {
  createMemoryReader,
  createMemoryWriter,
  type MemoryReader,
  type MemoryWriter,
} from './service.ts';
