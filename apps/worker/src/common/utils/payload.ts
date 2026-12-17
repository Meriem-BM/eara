import { JOBS, type JobKind, type JobPayload } from '@eara/core';
import type { z } from 'zod';

const SCHEMAS: { [K in JobKind]: z.ZodType<JobPayload<K>> } = JOBS;

/** What a job of this kind carries, read back from the database; null when it doesn't parse. */
export function parsePayload<K extends JobKind>(kind: K, payload: unknown): JobPayload<K> | null {
  return SCHEMAS[kind].safeParse(payload).data ?? null;
}
