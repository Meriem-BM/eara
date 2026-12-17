import { EaraError } from '@eara/core';
import type { z } from 'zod';

/** The paths of the invalid fields, never their values: errors are returned and logged. */
export function parseFields<T extends z.ZodType>(
  schema: T,
  input: unknown,
  source: 'body' | 'query',
): z.infer<T> {
  const parsed = schema.safeParse(input);
  if (parsed.success) return parsed.data;
  const label = source === 'body' ? 'fields' : 'parameters';
  const paths = parsed.error.issues.map((issue) => issue.path.join('.') || `(${source})`);
  throw new EaraError('invalid_input', `invalid ${label}: ${[...new Set(paths)].join(', ')}`);
}
