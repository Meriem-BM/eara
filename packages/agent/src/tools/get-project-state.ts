import { z } from 'zod';
import { defineReadTool } from './kit.ts';
import { recordReceipt } from './records.ts';

export const getProjectState = defineReadTool({
  name: 'get_project_state',
  description:
    'Where a project stands: its current decisions, statuses and risks, its open commitments, and conflicts nobody has settled. For "where are we on X".',
  input: z.object({
    project: z.string().min(1).describe('The project, client or product, by name.'),
  }),
  surfaces: ['chat', 'email'],
  run: async (ctx, input) => {
    const state = await ctx.reader.projectState(ctx.scope, input.project);
    return {
      receipts: [...state.records, ...state.openCommitments].map(recordReceipt),
      data: {
        unresolvedConflicts: state.contradictions.map(({ a, b }) => [a.content, b.content]),
      },
    };
  },
});
