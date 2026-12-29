import { z } from 'zod';

export const YesOrNo = z.object({ answer: z.enum(['yes', 'no']) });
export const Judgment = z.object({
  reasoning: z.string(),
  final: z.enum(['Correct', 'Incorrect']),
});
