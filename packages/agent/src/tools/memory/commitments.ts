import { CommitmentState } from '@eara/core';
import { z } from 'zod';
import { defineReadTool } from '../definition.ts';
import { dueAndState } from '../utils/commitments.ts';
import { PastDay, pointInTime } from '../utils/days.ts';
import { recordReceipt } from '../utils/records.ts';

export const listCommitmentsTool = defineReadTool({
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
