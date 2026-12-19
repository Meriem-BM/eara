import { EaraError, type Receipt, type RecordView } from '@eara/core';
import { z } from 'zod';
import type { ToolContext } from '../definition.ts';

// Records as the model reads them: a receipt it may cite, found again by its ref.

export const RecordRefInput = z.object({
  ref: z.string().min(1).describe('The ref of a record found in this conversation.'),
});

const capitalized = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const day = (date: Date) => date.toISOString().slice(0, 10);

/** "Commitment (open, due 2026-12-18; earlier version), from 2026-12-10: Sara will send the contract." */
export function recordReceipt(record: RecordView): Receipt {
  const notes = [
    record.commitmentState,
    record.attrs.dueDate === undefined ? null : `due ${record.attrs.dueDate}`,
    record.current ? null : 'earlier version',
  ].filter((note) => note !== null);
  const label =
    notes.length === 0
      ? capitalized(record.kind)
      : `${capitalized(record.kind)} (${notes.join('; ')})`;
  return {
    type: 'record',
    id: record.id,
    text: `${label}, from ${day(record.validFrom)}: ${record.content}`,
    recordKind: record.kind,
  };
}

/** The record a ref the model used stands for; only refs this run returned count. */
export function resolveRecordRef(ctx: ToolContext, ref: string): Receipt {
  const receipt = ctx.resolve(ref);
  if (receipt === undefined) {
    throw new EaraError('not_found', `No item ${ref} was returned in this conversation.`);
  }
  if (receipt.type === 'calendar' || receipt.type === 'live') {
    throw new EaraError('invalid_input', `${ref} came from a tool outside memory, not a record.`);
  }
  if (receipt.type !== 'record') {
    throw new EaraError(
      'invalid_input',
      `${ref} is a conversation excerpt, not a record; its text already says who said it and when.`,
    );
  }
  return receipt;
}

/** When in the conversation it was said: its start plus how far in. */
export const saidAt = (occurredAt: Date, startMs: number | null): string =>
  new Date(occurredAt.getTime() + (startMs ?? 0)).toISOString();
