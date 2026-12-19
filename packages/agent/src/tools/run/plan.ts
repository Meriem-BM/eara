import { z } from 'zod';
import { defineReadTool } from '../definition.ts';

export const PlanInput = z.object({
  goal: z.string().min(1).max(300).describe('What the person wants, in a few words.'),
  finish: z
    .enum(['answer', 'reply', 'introduce', 'no_reply'])
    .describe('The finishing tool you expect to end with.'),
  steps: z
    .array(
      z.object({
        tool: z.string().min(1).describe('A tool you will call.'),
        why: z.string().min(1).max(200).describe('What it is for.'),
      }),
    )
    .max(8)
    .describe('The steps you will take, in order: lookups and changes.'),
});

/**
 * Says how the run means to go. Offered only with tools that change something, which
 * won't run before it; what was planned is then measured against what ran.
 */
export const planTool = defineReadTool({
  name: 'plan',
  description:
    'Before any tool that changes something (booking, sending, opening or closing), state your plan: the goal, every step in order (lookups and changes), each with why, and how you will finish. Name each tool exactly as it is listed (`close_issue`), never a prefix or a wrapper. Then take the steps. Call it again only if what you found changes the plan. To finish, say what you did and what you found, with `answer`, citing what the tools returned (an issue, a booking, a meeting, a memory).',
  input: PlanInput,
  surfaces: ['chat', 'email'],
  run: async () => ({
    receipts: [],
    data: { noted: true, next: 'Now take the steps you planned.' },
  }),
});
