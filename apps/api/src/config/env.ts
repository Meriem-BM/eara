import { z } from 'zod';

const ApiEnv = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(8787),
  DATABASE_URL: z.url(),
  DATABASE_WORKER_URL: z.url(),
  // The identity provider that signs users in: its public keys, and the issuer and
  // audience its tokens must name.
  AUTH_JWKS_URL: z.url(),
  AUTH_ISSUER: z.string().min(1),
  AUTH_AUDIENCE: z.string().min(1),
});
export type ApiEnv = z.infer<typeof ApiEnv>;

/** Parsed once at startup. Errors name the variables, never their values. */
export function readApiEnv(source: NodeJS.ProcessEnv): ApiEnv {
  const parsed = ApiEnv.safeParse(source);
  if (!parsed.success) {
    const names = parsed.error.issues.map((issue) => issue.path.join('.')).join(', ');
    throw new Error(`Missing or invalid env: ${names}`);
  }
  return parsed.data;
}
