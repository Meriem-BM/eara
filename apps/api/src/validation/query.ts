import { EaraError } from '@eara/core';
import type { Context } from 'hono';
import type { z } from 'zod';
import { invalidFields } from './fields.ts';

/** Parses query-string parameters, with the same field-names-only errors. */
export function parseQuery<T extends z.ZodType>(c: Context, schema: T): z.infer<T> {
  const parsed = schema.safeParse(c.req.query());
  if (!parsed.success) {
    throw new EaraError(
      'invalid_input',
      `invalid parameters: ${invalidFields(parsed.error, '(query)')}`,
    );
  }
  return parsed.data;
}
