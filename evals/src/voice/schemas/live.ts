import { z } from 'zod';

const Words = z.array(z.string().min(1)).default([]);

export const Step = z.object({
  /** Who talks. Left out for a noise. */
  who: z.string().min(1).optional(),
  say: z.string().min(1).optional(),
  /** Steady noise instead of words. */
  noiseMs: z.number().positive().optional(),
  /** 1 is a normal voice. For a noise, its loudness. */
  volume: z.number().positive().default(1),
  /** What to wait for before this step, and how long after it. */
  after: z.enum(['before', 'eara starts', 'eara ends']).default('before'),
  waitMs: z.number().nonnegative().default(800),
  /** What Eara does about it. Left out when it doesn't matter. */
  expect: z.enum(['answers', 'stays quiet', 'stops', 'keeps talking']).optional(),
  mustInclude: Words,
  /** One of these is enough. */
  mustIncludeOne: Words,
  mustNotInclude: Words,
});
export type Step = z.infer<typeof Step>;

export const LiveCase = z.object({
  id: z.string().min(1),
  /** Who is in the meeting. The first one invited Eara. */
  room: z.array(z.string().min(1)).min(1),
  /** Noise under the whole meeting. */
  noise: z.number().nonnegative().default(0),
  /** How late the meeting platform says that someone started talking. */
  speechOnLateMs: z.number().nonnegative().default(200),
  steps: z.array(Step).min(1),
});
export type LiveCase = z.infer<typeof LiveCase>;

export const Transcription = z.object({
  results: z.object({
    channels: z.array(
      z.object({ alternatives: z.array(z.object({ transcript: z.string() })).min(1) }),
    ),
  }),
});
