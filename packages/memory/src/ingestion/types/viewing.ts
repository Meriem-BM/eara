import type { Thread } from '@eara/core';
import type { Batch } from './batch.ts';

export interface Viewing {
  batch: Batch;
  /** The thread the batch is added to, or null for a new one. */
  thread: Thread | null;
  /** The member a chat or email came in through. They can always see it. */
  broughtBy: string | null;
}
