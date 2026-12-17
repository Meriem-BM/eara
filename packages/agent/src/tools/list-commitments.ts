import { CommitmentState } from '@eara/core';
import { z } from 'zod';
import { defineReadTool } from './kit.ts';
import { recordReceipt } from './records.ts';

export const listCommitments = defineReadTool({
  name: 'list_commitments',
  description:
    'Promises people made, the newest first: by who owes them, project, due date or state. For "what did X promise", "what is overdue", "what is due this week".',
  input: z.object({
    person: z.string().min(1).optional().describe('Who owes it: a name, or "me" for the asker.'),
    project: z.string().min(1).optional().describe('A project, client or product it is about.'),
    dueBy: z.iso.date().optional().describe('Due on or before this day (YYYY-MM-DD).'),
    state: CommitmentState.optional().describe('Only open, done, dropped or overdue ones.'),
  }),
  surfaces: ['chat', 'email'],
  run: async (ctx, input) => {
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
      ...(input.dueBy === undefined ? {} : { dueBy: new Date(`${input.dueBy}T00:00:00Z`) }),
      ...(input.state === undefined ? {} : { commitmentState: input.state }),
    });
    return { receipts: records.map(recordReceipt) };
  },
});
