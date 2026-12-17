import { EaraError } from '@eara/core';
import type { Context } from 'hono';
import type { z } from 'zod';
import { parseFields } from './fields.ts';

/** Parses a JSON body. The error names the invalid fields, never their values. */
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
  return parseFields(schema, body, 'body');
}
