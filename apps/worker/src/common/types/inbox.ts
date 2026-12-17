import type { Clock, InboundQueue } from '@eara/core';
import type { MemoryWriter } from '@eara/memory';

export interface InboxDeps {
  queue: InboundQueue;
  write: MemoryWriter;
  clock: Clock;
  /** A thread is ready once it has been quiet this long, or this many messages wait. */
  limits: { quietMs: number; maxBatch: number };
}

export interface DrainResult {
  threads: number;
  processed: number;
  failed: number;
}
