import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';

export const QUESTIONS_FILE = join(import.meta.dirname, '../fixtures/fernway/questions.json');

/** One eval question (SPEC §9.2). */
export const EvalQuestion = z.object({
  id: z.string().min(1),
  askedBy: z.string().min(1),
  question: z.string().min(1),
  asOf: z.iso.datetime({ offset: true }).optional(),
  expected: z.object({
    answerIncludes: z.array(z.string()),
    citeThreads: z.array(z.string()),
    abstain: z.boolean(),
  }),
  tags: z.array(z.string().min(1)).min(1),
});
export type EvalQuestion = z.infer<typeof EvalQuestion>;

export function loadQuestions(file = QUESTIONS_FILE): EvalQuestion[] {
  if (!existsSync(file)) return [];
  return z.array(EvalQuestion).parse(JSON.parse(readFileSync(file, 'utf8')));
}

export const isLeakQuestion = (question: EvalQuestion) =>
  question.tags.some((tag) => tag.startsWith('private'));
