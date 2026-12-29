import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';

const QUESTIONS_FILE = join(import.meta.dirname, '../../datasets/fernway/questions.json');

/** One eval question, plus a reference answer for the judge and words a leak would show. */
export const EvalQuestion = z
  .object({
    id: z.string().min(1),
    askedBy: z.string().min(1),
    question: z.string().min(1),
    asOf: z.iso.datetime({ offset: true }).optional(),
    expected: z.object({
      answerIncludes: z.array(z.string()),
      /** Meeting external ids the citations may point at. */
      citeThreads: z.array(z.string()),
      /** Hand-label ids (labels/<meeting>.json) holding the facts a good answer needs. */
      evidence: z.array(z.string().min(1)),
      /** 'either': abstaining is right, and so is an answer that says nothing was decided. */
      abstain: z.union([z.boolean(), z.literal('either')]),
      /** What a correct answer says. The judge grades against it. */
      reference: z.string().min(1).optional(),
      /** Words that would only appear if the answer used something the asker can't see. */
      mustNotInclude: z.array(z.string().min(1)).optional(),
      /** Words of a wrong fact. Saying one makes the answer wrong, not a leak. */
      mustNotClaim: z.array(z.string().min(1)).optional(),
      /** The agent's right first lookups: any one of these is a good start. */
      firstTools: z.array(z.string().min(1)).min(1).optional(),
    }),
    tags: z.array(z.string().min(1)).min(1),
  })
  .refine((q) => q.expected.abstain === true || q.expected.reference !== undefined, {
    message: 'an answerable question needs a reference answer',
    path: ['expected', 'reference'],
  })
  .refine((q) => q.expected.abstain !== true || q.expected.evidence.length === 0, {
    message: 'a question that must abstain has no evidence',
    path: ['expected', 'evidence'],
  });
export type EvalQuestion = z.infer<typeof EvalQuestion>;

export function loadQuestions(file = QUESTIONS_FILE): EvalQuestion[] {
  if (!existsSync(file)) return [];
  return z.array(EvalQuestion).parse(JSON.parse(readFileSync(file, 'utf8')));
}

export const isLeakQuestion = (question: EvalQuestion) =>
  question.tags.some((tag) => tag.startsWith('private'));
