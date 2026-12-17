import { CommitmentState } from '@eara/core';
import { z } from 'zod';
import { defineReadTool, PastDay, pointInTime } from './kit.ts';
import { recordReceipt } from './records.ts';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Overdue is worked out, not stored: still open, and due before today. "Today" is the
 * UTC day the model was given, or the past day asked about, so the two never disagree.
 */
function dueAndState(
  now: Date,
  { dueBy, state }: { dueBy?: string | undefined; state?: CommitmentState | undefined },
): { dueBy?: Date; commitmentState?: CommitmentState } {
  const asked = dueBy === undefined ? undefined : new Date(`${dueBy}T00:00:00Z`);
  if (state !== 'overdue') {
    return {
      ...(asked === undefined ? {} : { dueBy: asked }),
      ...(state === undefined ? {} : { commitmentState: state }),
    };
  }
  const yesterday = new Date(now.getTime() - DAY_MS);
  return {
    dueBy: asked === undefined || asked > yesterday ? yesterday : asked,
    commitmentState: 'open',
  };
}

export const listCommitments = defineReadTool({
  name: 'list_commitments',
  description:
    'Promises people made, the newest first: by who owes them, project, due date or state. For "what did X promise", "what is overdue", "what is due this week".',
  input: z.object({
    person: z.string().min(1).optional().describe('Who owes it: a name, or "me" for the asker.'),
    project: z.string().min(1).optional().describe('A project, client or product it is about.'),
    dueBy: z.iso.date().optional().describe('Due on or before this day (YYYY-MM-DD).'),
    state: CommitmentState.optional().describe(
      'Only open, done, dropped or overdue ones. Overdue: still open after its due day.',
    ),
    asOf: PastDay,
  }),
  surfaces: ['chat', 'email'],
  run: async (ctx, input) => {
    const past = pointInTime(ctx, input.asOf);
    const records = await ctx.reader.listRecords(ctx.scope, {
      kind: 'commitment',
      entityName: input.project ?? null,
      includeHistory: false,
      ...(input.person === undefined
        ? {}
        : {
            heldBy:
              input.person.toLowerCase() === 'me'
                ? { names: [], personIds: [ctx.asker.id] }
                : { names: [input.person], personIds: [] },
          }),
      ...dueAndState(past.asOf ?? ctx.now, input),
      ...past,
    });
    return { receipts: records.map(recordReceipt) };
  },
});
