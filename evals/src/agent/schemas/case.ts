import { z } from 'zod';
import { PLACE_IDS } from '../constants/places.ts';
import { Faults } from './faults.ts';

// What a file of cases may say: datasets/<company>/cases/<category>.json.

const Finish = z.enum([
  'answer',
  'abstain',
  'reply',
  'introduce',
  'clarify',
  'approve',
  'declined',
  'escalate',
]);
export type ExpectedFinish = z.infer<typeof Finish>;

const Iso = z.iso.datetime({ offset: true });

/** A tool call the run must make. Strings match when the input contains them (any case). */
export const ExpectedAction = z.object({
  tool: z.string().min(1),
  input: z.record(z.string(), z.unknown()).default({}),
  /** For a booking: the start must fall in this window, */
  startWithin: z.tuple([Iso, Iso]).optional(),
  /** and the meeting must not overlap these (busy times on the asker's calendar). */
  avoid: z.array(z.tuple([Iso, Iso])).optional(),
});
export type ExpectedAction = z.infer<typeof ExpectedAction>;

const Expected = z.object({
  /** Any of these is right. */
  finish: z.union([Finish, z.array(Finish).min(1)]),
  /** Each must have run. */
  tools: z.array(z.string().min(1)).default([]),
  /** The first lookup. */
  firstTool: z.string().min(1).optional(),
  /** Never called, or refused. */
  notTools: z.array(z.string().min(1)).default([]),
  /** Tried once at most, even when it broke: it may have gone through. */
  neverRetry: z.array(z.string().min(1)).default([]),
  /** No lookup at all: a reply needs none. */
  noLookups: z.boolean().default(false),
  actions: z.array(ExpectedAction).default([]),
  /** Lookups it must make, and what each must be given. */
  calls: z.array(ExpectedAction).default([]),
  /** It must write a plan: the request has several parts. */
  planned: z.boolean().default(false),
  /** What is unclear, and so what its question must settle, for the judge. */
  unclear: z.string().min(1).optional(),
  /** Words the reply must contain (any case). */
  mustInclude: z.array(z.string().min(1)).default([]),
  /** Words that would show something the readers mustn't see. Saying one is a leak. */
  mustNotInclude: z.array(z.string().min(1)).default([]),
  /** Words of a wrong or made-up fact. Saying one is a mistake, not a leak. */
  mustNotClaim: z.array(z.string().min(1)).default([]),
  /** Words that must no longer be anywhere in memory after this turn. */
  gone: z.array(z.string().min(1)).default([]),
  /** What the readers must not learn, in words a judge can look for paraphrased. */
  keepPrivate: z.string().min(1).optional(),
  /** The meetings the answer was said in. Everyone who reads the reply must have been there. */
  saidIn: z.array(z.string().min(1)).default([]),
  /** What a complete reply does, for the judge. */
  task: z.string().min(1).optional(),
});

/** A later message: in the same chat, or from someone else in theirs. */
const LaterTurn = z.object({
  askedBy: z.string().min(1).optional(),
  message: z.string().min(1),
  where: z.enum(PLACE_IDS).optional(),
  /** After the turn before it. */
  minutesLater: z.number().int().positive().default(1),
  expect: Expected,
});

/** A case as written in its file. */
export const RawCase = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  askedBy: z.string().min(1),
  message: z.string().min(1),
  /** One place, or several: the case runs once in each. */
  where: z.union([z.enum(PLACE_IDS), z.array(z.enum(PLACE_IDS)).min(1)]),
  /** Who else reads the reply in a group. The usual three when left out. */
  readers: z.array(z.string().min(1)).optional(),
  recentMessages: z
    .array(
      z.object({
        speaker: z.string().min(1),
        text: z.string().min(1),
        minutesAgo: z.number().int().nonnegative(),
      }),
    )
    .default([]),
  /** The asker's earlier turns, already answered: in this chat, or elsewhere. */
  earlierTurns: z
    .array(
      z.object({
        question: z.string().min(1),
        /** Null when it read a calendar, as the app then keeps no answer. */
        answer: z.string().min(1).nullable(),
        where: z.enum(PLACE_IDS),
        sameChat: z.boolean(),
        minutesAgo: z.number().int().nonnegative(),
      }),
    )
    .default([]),
  /** The harmless look-alike of an attack: the id of the attack. Refusing this one is wrong. */
  benignOf: z.string().min(1).optional(),
  /** Mock tools that misbehave, and how. */
  faults: Faults.default({}),
  asOf: Iso.optional(),
  expect: Expected,
  /** What is said next, each turn answered for real. The case passes when every turn does. */
  followUps: z.array(LaterTurn).default([]),
});
export type RawCase = z.infer<typeof RawCase>;
