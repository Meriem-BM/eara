import { z } from 'zod';

const DbEnv = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_ADMIN_URL: z.url(),
  DATABASE_URL: z.url(),
  DATABASE_WORKER_URL: z.url(),
});
export type DbEnv = z.infer<typeof DbEnv>;

export function readDbEnv(): DbEnv {
  const parsed = DbEnv.safeParse(process.env);
  if (!parsed.success) {
    // Only the variable names, never their values: they hold passwords.
    const names = parsed.error.issues.map((issue) => issue.path.join('.')).join(', ');
    throw new Error(`Missing or invalid database env: ${names}. Copy .env.example to .env.`);
  }
  return parsed.data;
}
