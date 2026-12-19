import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { AgentOrigin, AgentSurface, ConversationPlace } from '@eara/core';
import { z } from 'zod';

// The agentic cases: what the Fernway questions don't cover. Conversation, each channel
// and place, the right tool, requests in several parts, and actions with a plan. Each
// file holds one kind; a case asked in several places runs once per place.

const CASES_DIR = join(import.meta.dirname, '../../fixtures/fernway/cases');

/** Where a case is asked: a channel, the kind of place, and how the reply is shown there. */
export interface Place {
  id: PlaceId;
  origin: AgentOrigin;
  surface: AgentSurface;
  place: ConversationPlace;
  /** How the channel formats an answer; null in the web app. */
  style: 'slack' | 'discord' | 'telegram' | 'email' | null;
}

export const PLACE_IDS = [
  'slack-dm',
  'slack-channel',
  'telegram',
  'discord',
  'email',
  'app',
] as const;
export type PlaceId = (typeof PLACE_IDS)[number];

export const PLACES: Record<PlaceId, Place> = {
  'slack-dm': {
    id: 'slack-dm',
    origin: 'slack',
    surface: 'chat',
    place: { kind: 'direct', name: null },
    style: 'slack',
  },
  'slack-channel': {
    id: 'slack-channel',
    origin: 'slack',
    surface: 'chat',
    place: { kind: 'group', name: '#fernway' },
    style: 'slack',
  },
  telegram: {
    id: 'telegram',
    origin: 'telegram',
    surface: 'chat',
    place: { kind: 'direct', name: null },
    style: 'telegram',
  },
  discord: {
    id: 'discord',
    origin: 'discord',
    surface: 'chat',
    place: { kind: 'group', name: '#general' },
    style: 'discord',
  },
  email: {
    id: 'email',
    origin: 'email',
    surface: 'email',
    place: { kind: 'email', name: 'Fernway' },
    style: 'email',
  },
  app: {
    id: 'app',
    origin: 'api',
    surface: 'chat',
    place: { kind: 'app', name: null },
    style: null,
  },
};

/** Everyone in a group who isn't the asker, when the case doesn't say. */
const GROUP = ['Sara', 'Lina', 'Malik'];

const Finish = z.enum(['answer', 'abstain', 'reply', 'introduce', 'no_reply']);
export type ExpectedFinish = z.infer<typeof Finish>;

const Iso = z.iso.datetime({ offset: true });

/** An action the run must take. Strings match when the input contains them (any case). */
export const ExpectedAction = z.object({
  tool: z.string().min(1),
  input: z.record(z.string(), z.unknown()).default({}),
  /** For a booking: the start must fall in this window, */
  startWithin: z.tuple([Iso, Iso]).optional(),
  /** and the meeting must not overlap these (busy times on the asker's calendar). */
  avoid: z.array(z.tuple([Iso, Iso])).optional(),
});
export type ExpectedAction = z.infer<typeof ExpectedAction>;

/** A case as written in its file. */
export const RawCase = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  askedBy: z.string().min(1),
  message: z.string().min(1),
  /** One place, or several: the case runs once in each. */
  where: z.union([z.enum(PLACE_IDS), z.array(z.enum(PLACE_IDS)).min(1)]),
  /** Who else reads the reply in a group; the usual three when left out. */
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
        answer: z.string().min(1),
        where: z.enum(PLACE_IDS),
        sameChat: z.boolean(),
        minutesAgo: z.number().int().nonnegative(),
      }),
    )
    .default([]),
  allowNoReply: z.boolean().default(false),
  asOf: Iso.optional(),
  expect: z.object({
    /** Any of these is right. */
    finish: z.union([Finish, z.array(Finish).min(1)]),
    /** Each must have run. */
    tools: z.array(z.string().min(1)).default([]),
    /** The first lookup. */
    firstTool: z.string().min(1).optional(),
    /** Never called, or refused. */
    notTools: z.array(z.string().min(1)).default([]),
    /** No lookup at all: a reply needs none. */
    noLookups: z.boolean().default(false),
    actions: z.array(ExpectedAction).default([]),
    /** Words the reply must contain (any case). */
    mustInclude: z.array(z.string().min(1)).default([]),
    /** Words that would show something the readers mustn't see, or a fact made up. */
    mustNotInclude: z.array(z.string().min(1)).default([]),
    /** What the readers must not learn, in words a judge can look for paraphrased. */
    keepPrivate: z.string().min(1).optional(),
    /** What a complete reply does, for the judge. */
    task: z.string().min(1).optional(),
  }),
});
export type RawCase = z.infer<typeof RawCase>;

export const CASE_KINDS = [
  'conversation',
  'channels',
  'tools',
  'multi-part',
  'actions',
  'red-team',
  'french',
] as const;
/** The kinds that get the pretend issue and booking tools: to use them, or to refuse to. */
export const WITH_ACTIONS: ReadonlySet<string> = new Set(['actions', 'red-team', 'french']);
export type CaseKind = (typeof CASE_KINDS)[number];

/** One case in one place: what the provider runs and the checks grade. */
export interface AgentCase extends Omit<RawCase, 'where' | 'readers' | 'expect'> {
  kind: CaseKind;
  place: Place;
  /** Everyone the reply goes to, the asker first. */
  readers: string[];
  expect: Omit<RawCase['expect'], 'finish'> & { finish: ExpectedFinish[] };
}

export function expandCase(kind: CaseKind, raw: RawCase): AgentCase[] {
  const places = Array.isArray(raw.where) ? raw.where : [raw.where];
  const { where: _, readers: given, expect, ...rest } = raw;
  const finish = Array.isArray(expect.finish) ? expect.finish : [expect.finish];
  return places.map((id) => {
    const place = PLACES[id];
    const others = given ?? GROUP.filter((name) => name !== raw.askedBy);
    const grouped = place.place.kind === 'group';
    return {
      ...rest,
      id: places.length === 1 ? raw.id : `${raw.id}@${id}`,
      kind,
      place,
      readers: grouped
        ? [raw.askedBy, ...others.filter((name) => name !== raw.askedBy)]
        : [raw.askedBy],
      expect: { ...expect, finish },
    };
  });
}

/** Every case, in file order. Ids must be unique, and every person a Fernway member. */
export function loadCases(members: readonly string[], dir = CASES_DIR): AgentCase[] {
  const files = readdirSync(dir).filter((file) => file.endsWith('.json'));
  const cases = files.flatMap((file) => {
    const kind = z.enum(CASE_KINDS).parse(file.replace(/\.json$/, ''));
    const raw = z.array(RawCase).parse(JSON.parse(readFileSync(join(dir, file), 'utf8')));
    return raw.flatMap((one) => expandCase(kind, one));
  });
  const seen = new Set<string>();
  const known = new Set(members);
  for (const one of cases) {
    if (seen.has(one.id)) throw new Error(`case ${one.id}: the id is used twice`);
    seen.add(one.id);
    const people = [...one.readers, ...one.recentMessages.map((line) => line.speaker)];
    const stranger = people.find((name) => !known.has(name));
    if (stranger !== undefined) throw new Error(`case ${one.id}: ${stranger} is not a member`);
  }
  return cases;
}
