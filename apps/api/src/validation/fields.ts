import type { z } from 'zod';

/** The paths of the invalid fields, never their values: errors are returned and logged. */
export function invalidFields(error: z.ZodError, whole: string): string {
  const paths = error.issues.map((issue) => issue.path.join('.') || whole);
  return [...new Set(paths)].join(', ');
}
