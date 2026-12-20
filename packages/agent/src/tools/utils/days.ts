import { z } from 'zod';
import type { ToolContext } from '../definition.ts';

// Days as the model gives them (YYYY-MM-DD, UTC), and the instants they stand for.

/** A day's first second. */
export const dayStart = (day: string) => `${day}T00:00:00Z`;
/** A day's last second: "as things stood on the 20th" includes what was said that day. */
export const dayEnd = (day: string) => `${day}T23:59:59Z`;

/** The input of a tool that can look at a past day. */
export const PastDay = z.iso
  .date()
  .optional()
  .describe('How things stood on this past day (YYYY-MM-DD).');

/** When to look: the past day the model named (its end), else the one the question is about. */
export function pointInTime(ctx: ToolContext, day: string | undefined): { asOf?: Date } {
  if (day !== undefined) return { asOf: new Date(dayEnd(day)) };
  return ctx.asOf === undefined ? {} : { asOf: ctx.asOf };
}
