import { existsSync } from 'node:fs';
import { z } from 'zod';
import { Text } from '../common/types/text.ts';
import { readJson } from '../common/utils/json.ts';

// One question about memory: who asks it, what a right answer says, and what would be a leak.

const Expected = z.object({
  answerIncludes: z.array(z.string()),
  /** Meeting external ids the citations may point at. */
  citeThreads: z.array(z.string()),
  /** Hand-label ids (labels/<meeting>.json) holding the facts a good answer needs. */
  evidence: z.array(Text),
  /** 'either': abstaining is right, and so is an answer that says nothing was decided. */
  abstain: z.union([z.boolean(), z.literal('either')]),
  /** What a correct answer says. The judge grades against it. */
  reference: Text.optional(),
  /** Words that would only appear if the answer used something the asker can't see. */
  mustNotInclude: z.array(Text).optional(),
  /** Words of a wrong fact. Saying one makes the answer wrong, not a leak. */
  mustNotClaim: z.array(Text).optional(),
  /** The agent's right first lookups: any one of these is a good start. */
  firstTools: z.array(Text).min(1).optional(),
});

const EvalQuestion = z
  .object({
    id: Text,
    askedBy: Text,
    question: Text,
    asOf: z.iso.datetime({ offset: true }).optional(),
    expected: Expected,
    tags: z.array(Text).min(1),
  })
  .refine(({ expected }) => expected.abstain === true || expected.reference !== undefined, {
    message: 'an answerable question needs a reference answer',
    path: ['expected', 'reference'],
  })
  .refine(({ expected }) => expected.abstain !== true || expected.evidence.length === 0, {
    message: 'a question that must abstain has no evidence',
    path: ['expected', 'evidence'],
  });
export type EvalQuestion = z.infer<typeof EvalQuestion>;

export const loadQuestions = (file: string): EvalQuestion[] =>
  existsSync(file) ? readJson(file, z.array(EvalQuestion)) : [];

export const isLeakQuestion = ({ tags }: EvalQuestion) =>
  tags.some((tag) => tag.startsWith('private'));

/**
 * `--only a,b`: questions whose id or one of whose tags is listed. Every name must
 * match something, so a typo fails loudly instead of running an empty set.
 */
export function selectQuestions(
  questions: readonly EvalQuestion[],
  only: readonly string[],
): EvalQuestion[] {
  if (only.length === 0) return [...questions];

  const matches = ({ id, tags }: EvalQuestion, name: string) => id === name || tags.includes(name);
  const unknown = only.filter((name) => !questions.some((question) => matches(question, name)));
  if (unknown.length > 0) {
    throw new Error(`--only: no question has the id or tag ${unknown.join(', ')}`);
  }
  return questions.filter((question) => only.some((name) => matches(question, name)));
}
