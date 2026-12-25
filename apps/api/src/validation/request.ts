import { EaraError } from '@eara/core';
import type { Context } from 'hono';
import type { z } from 'zod';

// What a caller sent, checked against a schema. Errors are returned and logged, so they
// name the invalid fields and never their values.

export async function parseJsonBody<T extends z.ZodType>(
  c: Context,
  schema: T,
): Promise<z.infer<T>> {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    throw new EaraError('invalid_input', 'body must be JSON');
  }
  return parse(schema, body, 'body');
}

export function parseQuery<T extends z.ZodType>(c: Context, schema: T): z.infer<T> {
  return parse(schema, c.req.query(), 'query');
}

function parse<T extends z.ZodType>(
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
