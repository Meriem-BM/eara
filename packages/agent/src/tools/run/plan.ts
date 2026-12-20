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
  parts: z
    .array(
      z.object({
        id: z.string().min(1).max(20).describe('A short name for it, e.g. owner.'),
        text: z.string().min(1).max(200).describe('What it is, in a few words.'),
      }),
    )
    .max(6)
    .optional()
    .describe(
      'The separate things the person asked for, when there is more than one (e.g. a date and an owner), or the change they asked you to make. Leave out for a single question.',
    ),
});
export type PlanInput = z.infer<typeof PlanInput>;

/**
 * Says how the run means to go, and what was asked: its parts, which the answer must then
 * account for. Optional, but tools that change something won't run before it; what was
 * planned is measured against what ran.
 */
export const planTool = defineReadTool({
  name: 'plan',
  description:
    'State your plan: the goal, the parts of the request when it has more than one, every step in order (lookups and changes), each with why, and how you will finish. Call it in the same step as your first lookups, and only when the request has several parts or you will change something (booking, sending, opening or closing): a single question needs no plan. Name each tool exactly as it is listed (`close_issue`), never a prefix or a wrapper. Call it again only if what you found changes the plan. To finish, say what you did and what you found, with `answer`, citing what the tools returned (an issue, a booking, a meeting, a memory).',
  input: PlanInput,
  surfaces: ['chat', 'email'],
  run: async () => ({
    receipts: [],
    data: { noted: true, next: 'Now take the steps you planned.' },
  }),
});
