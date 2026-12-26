import type { Clock, Embedder, Extractor, Ids, Resolver, ScopedStore, Telemetry } from '@eara/core';
import type { SystemStore } from '@eara/core/system-store';

// What each side of memory needs. Reading never gets the system store.

/** For remembering. */
export interface WriteDeps {
  scopedStore: ScopedStore;
  systemStore: SystemStore;
  embedder: Embedder;
  extractor: Extractor;
  resolver: Resolver;
  clock: Clock;
  ids: Ids;
  /** How many messages a company can turn into memory in a day. The rest wait. */
  messagesPerDay?: number;
  /** Records how each save went. */
  telemetry?: Pick<Telemetry, 'followSave'>;
}

/** For correcting and forgetting. */
export type EditDeps = Pick<
  WriteDeps,
  'scopedStore' | 'systemStore' | 'embedder' | 'clock' | 'ids'
>;

/** For asking and browsing. */
export interface ReadDeps {
  scopedStore: ScopedStore;
  embedder: Embedder;
  clock: Clock;
}
