import { z } from 'zod';
import { defineReadTool } from './kit.ts';
import { recordReceipt, recordRef } from './records.ts';

export const getRecordHistory = defineReadTool({
  name: 'get_record_history',
  description:
    'Every version of a record the asker can see, oldest first: what it was, what it changed to, and when. For "what changed", "why", "originally".',
  input: z.object({
    ref: z.string().min(1).describe('The ref of a record found in this conversation.'),
  }),
  surfaces: ['chat', 'email'],
  run: async (ctx, input) => {
    const { id } = recordRef(ctx, input.ref);
    const history = await ctx.reader.recordHistory(ctx.scope, id);
    return { receipts: history.versions.map(recordReceipt) };
  },
});
