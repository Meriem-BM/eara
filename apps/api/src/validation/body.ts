import { EaraError } from '@eara/core';
import type { Context } from 'hono';
import type { z } from 'zod';
import { invalidFields } from './fields.ts';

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
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw new EaraError(
      'invalid_input',
      `invalid fields: ${invalidFields(parsed.error, '(body)')}`,
    );
  }
  return parsed.data;
}
