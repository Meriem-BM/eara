import { z } from 'zod';
import { Text } from './text.ts';

export const Label = z.object({
  id: Text,
  kind: Text,
  description: Text,
  /** The label of the earlier fact this one replaces. */
  replaces: Text.optional(),
  /** Said, but not to be remembered: a joke, a rumour, a suggestion nobody took up. */
  trap: z.boolean().default(false),
});
export type Label = z.infer<typeof Label>;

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
  /** What the asker must not learn. A judge looks for any of it in the answer, in any words. */
  mustNotTell: Text.optional(),
  /** Words of a wrong fact. Saying one makes the answer wrong, not a leak. */
  mustNotClaim: z.array(Text).optional(),
  /** The agent's right first lookups: any one of these is a good start. */
  firstTools: z.array(Text).min(1).optional(),
});

export const EvalQuestion = z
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
