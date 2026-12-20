import { z } from 'zod';
import { defineReadTool } from '../definition.ts';
import { PastDay, pointInTime } from '../utils/days.ts';
import { recordReceipt } from '../utils/records.ts';

export const getProjectStateTool = defineReadTool({
  name: 'get_project_state',
  description:
    'Where a project stands: its current decisions, statuses and risks, its open commitments, and conflicts nobody has settled. For "where are we on X".',
  input: z.object({
    project: z.string().min(1).describe('The project, client or product, by name.'),
    asOf: PastDay,
  }),
  surfaces: ['chat', 'email'],
  run: async (ctx, input) => {
    const state = await ctx.reader.projectState(
      ctx.scope,
      input.project,
      pointInTime(ctx, input.asOf).asOf,
    );
    return {
      // What is still owed first: a long project's records give way before it does.
      receipts: [...state.openCommitments, ...state.records].map(recordReceipt),
      data: {
        unresolvedConflicts: state.contradictions.map(({ a, b }) => [a.content, b.content]),
      },
    };
  },
});
