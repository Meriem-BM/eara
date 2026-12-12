import { type Clock, type InboundQueue, isEaraError } from '@eara/core';
import type { MemoryWriter } from '@eara/memory';
import { logError } from './log.ts';

export interface LoopDeps {
  queue: InboundQueue;
  write: MemoryWriter;
  clock: Clock;
  limits: { quietMs: number; maxBatch: number };
}

export interface TickResult {
  threads: number;
  processed: number;
  failed: number;
}

/**
 * One pass: drain every thread that is ready, one at a time. A thread that fails
 * keeps its rows for the next pass (memory counts the attempts) and is logged here,
 * the worker's edge, so the others still run.
 */
export async function runOnce(deps: LoopDeps): Promise<TickResult> {
  const quietBefore = new Date(deps.clock.now().getTime() - deps.limits.quietMs);
  const ready = await deps.queue.readyThreads(quietBefore, deps.limits.maxBatch);
  const result: TickResult = { threads: ready.length, processed: 0, failed: 0 };
  for (const thread of ready) {
    try {
      result.processed += (await deps.write.drainThread(thread)).processed;
    } catch (error) {
      result.failed += 1;
      logError('thread failed', {
        connectionId: thread.connectionId,
        error: isEaraError(error) ? error.code : error instanceof Error ? error.name : 'unknown',
      });
    }
  }
  return result;
}
