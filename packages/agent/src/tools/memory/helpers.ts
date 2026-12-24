import { EaraError, type Receipt, type RecordView } from '@eara/core';
import { z } from 'zod';
import { day, dayEnd } from '../../utils/dates.ts';
import { isFromMemory } from '../citable.ts';
import type { MemoryChanges, ToolContext } from '../definition.ts';

// What the memory tools share: their common inputs, and records as items the model can cite.

/** How things stood on a past day. */
export const PastDay = z.iso
  .date()
  .optional()
  .describe('How things stood on this past day (YYYY-MM-DD).');

/** The records a change is about, as the model names them. */
export const Refs = z.array(z.string().min(1)).max(10);

/** Uses the day the model gave, or the date the question is about. */
export function pointInTime(ctx: ToolContext, day: string | undefined): { asOf?: Date } {
  if (day !== undefined) return { asOf: new Date(dayEnd(day)) };
  return ctx.asOf === undefined ? {} : { asOf: ctx.asOf };
}

/** For example: "Commitment (open; due 2026-12-18), from 2026-12-10: Sara will send it." */
export function recordReceipt(record: RecordView): Receipt {
  const { id, kind, content, validFrom, commitmentState, current, attrs } = record;
  const notes = [
    commitmentState,
    attrs.dueDate === undefined ? null : `due ${attrs.dueDate}`,
    current ? null : 'earlier version',
  ].filter((note) => note !== null);

  const name = kind.charAt(0).toUpperCase() + kind.slice(1);
  const label = notes.length === 0 ? name : `${name} (${notes.join('; ')})`;
  const text = `${label}, from ${day(validFrom)}: ${content}`;
  return { type: 'record', id, text, recordKind: kind };
}

/** Finds the record behind a ref. Only refs from this run work. */
export function recordBehind(ctx: ToolContext, ref: string): Receipt {
  const item = ctx.resolve(ref);
  if (item === undefined) {
    throw new EaraError('not_found', `No item ${ref} was returned in this conversation.`);
  }
  if (!isFromMemory(item)) {
    throw new EaraError('invalid_input', `${ref} came from a tool outside memory, not a record.`);
  }
  if (item.type !== 'record') {
    throw new EaraError(
      'invalid_input',
      `${ref} is a conversation excerpt, not a record; its text already says who said it and when.`,
    );
  }
  return item;
}

/** These tools are only offered where memory can be changed. */
export function changesOf({ changes }: ToolContext): MemoryChanges {
  if (changes === null) throw new EaraError('forbidden', "Memory can't be changed from here.");
  return changes;
}
