import { z } from 'zod';

/** A finished meeting's transcript, as Recall's is turned into. Times are ISO strings here. */
export const TranscriptInput = z.object({
  externalId: z.string().min(1),
  title: z.string().min(1),
  seriesKey: z.string().min(1).optional(),
  startedAt: z.iso.datetime({ offset: true }),
  attendees: z
    .array(
      z.object({
        name: z.string().min(1),
        email: z.email().optional(),
      }),
    )
    .min(1),
  turns: z
    .array(
      z
        .object({
          speaker: z.string().min(1),
          startMs: z.number().int().nonnegative(),
          endMs: z.number().int().nonnegative(),
          text: z.string(),
        })
        .refine((turn) => turn.endMs >= turn.startMs, {
          message: 'endMs must not be before startMs',
          path: ['endMs'],
        }),
    )
    .min(1),
});
export type TranscriptInput = z.infer<typeof TranscriptInput>;

export const IngestResult = z.object({
  threadId: z.uuid(),
  episodes: z.number().int().nonnegative(),
  records: z.object({
    created: z.number().int().nonnegative(),
    duplicates: z.number().int().nonnegative(),
    superseded: z.number().int().nonnegative(),
    contradictions: z.number().int().nonnegative(),
    fulfilled: z.number().int().nonnegative(),
  }),
  extractor: z.string(),
  resolver: z.string(),
  ms: z.number().nonnegative(),
  /** Secrets taken out of it before it was remembered: a count, never what. */
  redacted: z.number().int().nonnegative(),
});
export type IngestResult = z.infer<typeof IngestResult>;
