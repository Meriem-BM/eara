import { logError } from '@eara/config';
import { errorCode } from '../common/errors/code.ts';
import type { DrainResult, InboxDeps } from '../common/types/schedule.ts';
import { before } from '../common/utils/time.ts';

/**
 * Turns every ready chat and email thread into memory, one at a time. A thread that
 * fails keeps its messages for a later pass, and the others still go ahead.
 */
export async function drainInbox(deps: InboxDeps): Promise<DrainResult> {
  const { queue, write, clock, limits } = deps;
  const ready = await queue.readyThreads(before(clock.now(), limits.quietMs), limits.maxBatch);
  const result: DrainResult = { threads: ready.length, processed: 0, failed: 0 };
  for (const thread of ready) {
    try {
      const { processed } = await write.drainThread(thread);
      result.processed += processed;
    } catch (error) {
      result.failed += 1;
      logError('thread failed', {
        connectionId: thread.connectionId,
        error: errorCode(error),
      });
    }
  }
  return result;
}
