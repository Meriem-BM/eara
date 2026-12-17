import type { z } from 'zod';

export type EnvSource = Record<string, string | undefined>;

/** Settings, parsed once at startup. Errors name the variables, never their values. */
export function readEnv<T extends z.ZodType>(schema: T, source: EnvSource): z.infer<T> {
  // .env.example leaves unused variables empty: that means not set.
  const filled = Object.entries(source).filter(([, value]) => value !== undefined && value !== '');
  const parsed = schema.safeParse(Object.fromEntries(filled));
  if (!parsed.success) {
    const names = parsed.error.issues.map((issue) => issue.path.join('.')).join(', ');
    throw new Error(`Missing or invalid env: ${names}`);
  }
  return parsed.data;
}

/** A check for `superRefine`: each service has all of its variables set, or none. */
export const allOrNone =
  (services: readonly z.ZodObject[]) =>
  (env: object, ctx: z.RefinementCtx): void => {
    for (const names of services.map((service) => Object.keys(service.shape))) {
      const missing = names.filter((name) => !(name in env));
      if (missing.length === names.length) continue;
      for (const name of missing) {
        ctx.addIssue({ code: 'custom', path: [name], message: 'required' });
      }
    }
  };
