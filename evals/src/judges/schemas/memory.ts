import { z } from 'zod';

const VerdictWire = z.object({ verdict: z.boolean(), reason: z.string() });
export const GradeWire = z
  .object({
    correct: VerdictWire,
    complete: VerdictWire,
    relevant: VerdictWire,
    faithful: z.object({
      supported: z.number().int().nonnegative(),
      claims: z.number().int().nonnegative(),
      unsupported: z.array(z.string()),
    }),
    citations: z.array(z.object({ index: z.number().int(), supports: z.boolean() })),
  })
  .refine((grade) => grade.faithful.supported <= grade.faithful.claims, {
    message: 'more supported claims than claims',
  });

// The model sees records by position only, so it can't invent or garble an id.
export const MatchWire = z.object({
  matches: z.array(z.object({ labelId: z.string(), recordIndexes: z.array(z.number().int()) })),
});

export const ChecksWire = z.object({
  records: z.array(
    z.object({
      index: z.number().int(),
      true: z.boolean(),
      rightPerson: z.boolean(),
      reason: z.string(),
    }),
  ),
});
