import { z } from 'zod';

/** One try at a job, as `app_enqueue_job` queues the first one. */
export const Try = z.object({
  jobId: z.uuid(),
  tries: z.number().int().positive(),
  /** Times it only waited for its service to be set up: not tries, and never too many. */
  waits: z.number().int().nonnegative().default(0),
  queue: z.string(),
  conversation: z.string().nullable(),
});
