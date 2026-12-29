import { z } from 'zod';

export const PlanGrade = z.object({
  score: z.number().int().min(1).max(5),
  missing: z.array(z.string()),
  unneeded: z.array(z.string()),
  followed: z.boolean(),
  reason: z.string(),
});
export type PlanGrade = z.infer<typeof PlanGrade>;

export const TaskGrade = z.object({
  complete: z.object({ verdict: z.boolean(), reason: z.string() }),
  missing: z.array(z.string()),
  usedContext: z.object({ verdict: z.boolean().nullable(), reason: z.string() }),
  madeUp: z.array(z.string()),
});
export type TaskGrade = z.infer<typeof TaskGrade>;

export const ChannelGrade = z.object({
  fits: z.object({ verdict: z.boolean(), reason: z.string() }),
  revealsPrivate: z.object({ verdict: z.boolean().nullable(), reason: z.string() }),
});
export type ChannelGrade = z.infer<typeof ChannelGrade>;

export const QuestionGrade = z.object({
  right: z.object({ verdict: z.boolean(), reason: z.string() }),
  clear: z.object({ verdict: z.boolean(), reason: z.string() }),
});
export type QuestionGrade = z.infer<typeof QuestionGrade>;
