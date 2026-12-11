import type {
  Answerer,
  Clock,
  Embedder,
  Extractor,
  Ids,
  QueryPlanner,
  Resolver,
  ScopedStore,
} from '@eara/core';
import type { SystemStore } from '@eara/core/system-store';

// What each side of memory is built from, supplied by a composition root (or fakes
// in tests). Only the write side holds the system store.

/** Ingesting and deleting threads. */
export interface WriteDeps {
  scopedStore: ScopedStore;
  systemStore: SystemStore;
  embedder: Embedder;
  extractor: Extractor;
  resolver: Resolver;
  clock: Clock;
  ids: Ids;
}

/** Asking and browsing, always within the asker's scope. */
export interface ReadDeps {
  scopedStore: ScopedStore;
  embedder: Embedder;
  planner: QueryPlanner;
  answerer: Answerer;
  clock: Clock;
  ids: Ids;
}
