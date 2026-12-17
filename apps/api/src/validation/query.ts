import type { Context } from 'hono';
import type { z } from 'zod';
import { parseFields } from './fields.ts';

/** Parses query-string parameters, with the same field-names-only errors. */
export function parseQuery<T extends z.ZodType>(c: Context, schema: T): z.infer<T> {
  return parseFields(schema, c.req.query(), 'query');
}
