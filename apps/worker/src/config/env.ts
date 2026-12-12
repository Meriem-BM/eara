import { z } from 'zod';

const WorkerEnv = z.object({
  DATABASE_URL: z.url(),
  DATABASE_WORKER_URL: z.url(),
  /** A chat is processed once it has been quiet this long. */
  CHAT_QUIET_MS: z.coerce.number().int().positive().default(600_000),
  /** ...or once this many messages wait. */
  CHAT_MAX_BATCH: z.coerce.number().int().positive().default(30),
  WORKER_POLL_MS: z.coerce.number().int().positive().default(30_000),
});
export type WorkerEnv = z.infer<typeof WorkerEnv>;

/** Parsed once at startup. Errors name the variables, never their values. */
export function readWorkerEnv(source: NodeJS.ProcessEnv): WorkerEnv {
  const parsed = WorkerEnv.safeParse(source);
  if (!parsed.success) {
    const names = parsed.error.issues.map((issue) => issue.path.join('.')).join(', ');
    throw new Error(`Missing or invalid env: ${names}`);
  }
  return parsed.data;
}
