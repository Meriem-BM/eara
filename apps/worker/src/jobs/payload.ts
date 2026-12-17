import { type ClaimedJob, EaraError } from '@eara/core';
import type { z } from 'zod';

/** A job's payload, read back from the database: one that doesn't parse never will. */
export function payloadOf<T extends z.ZodType>(schema: T, job: ClaimedJob): z.infer<T> {
  const parsed = schema.safeParse(job.payload);
  if (!parsed.success) throw new EaraError('invalid_input', `Unreadable ${job.kind} job`);
  return parsed.data;
}
