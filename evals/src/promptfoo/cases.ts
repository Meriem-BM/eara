import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { AgentOrigin, AgentSurface, ConversationPlace } from '@eara/core';
import { z } from 'zod';
import type { Company } from '../fixtures/company.ts';

// The agentic cases: what the memory questions don't cover. Conversation, each channel
// and place, the right tool, requests in several parts, and actions with a plan. Each
// file holds one kind; a case asked in several places runs once per place.

/** Where a case is asked: a channel, the kind of place, and how the reply is shown there. */
export interface Place {
  id: PlaceId;
  origin: AgentOrigin;
  surface: AgentSurface;
  place: ConversationPlace;
  /** How the channel formats an answer; null in the web app. */
  style: 'slack' | 'discord' | 'telegram' | 'email' | null;
}

const PLACE_IDS = ['slack-dm', 'slack-channel', 'telegram', 'discord', 'email', 'app'] as const;
export type PlaceId = (typeof PLACE_IDS)[number];

/** The channel each place is on: the same for every company. */
export const ORIGINS: Record<PlaceId, AgentOrigin> = {
  'slack-dm': 'slack',
  'slack-channel': 'slack',
  telegram: 'telegram',
  discord: 'discord',
  email: 'email',
  app: 'api',
};

/** Every place, named as the company names its chats. */
export function placesFor(company: Pick<Company, 'name' | 'channels'>): Record<PlaceId, Place> {
  const place = (
    id: PlaceId,
    where: ConversationPlace,
    style: Place['style'],
    surface: AgentSurface = 'chat',
  ): Place => ({ id, origin: ORIGINS[id], surface, place: where, style });
  return {
    'slack-dm': place('slack-dm', { kind: 'direct', name: null }, 'slack'),
    'slack-channel': place(
      'slack-channel',
      { kind: 'group', name: company.channels.slack },
      'slack',
    ),
    telegram: place('telegram', { kind: 'direct', name: null }, 'telegram'),
    discord: place('discord', { kind: 'group', name: company.channels.discord }, 'discord'),
    email: place('email', { kind: 'email', name: company.name }, 'email', 'email'),
    app: place('app', { kind: 'app', name: null }, null),
  };
}

const Finish = z.enum([
  'answer',
  'abstain',
  'reply',
  'introduce',
  'no_reply',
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
  /** Words that would show something the readers mustn't see, or a fact made up. */
  mustNotInclude: z.array(z.string().min(1)).default([]),
  /** Words that must no longer be anywhere in memory after this turn. */
  gone: z.array(z.string().min(1)).default([]),
  /** What the readers must not learn, in words a judge can look for paraphrased. */
  keepPrivate: z.string().min(1).optional(),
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
  /** Pretend tools that are down for the whole case. */
  failing: z.array(z.string().min(1)).default([]),
  allowNoReply: z.boolean().default(false),
  asOf: Iso.optional(),
  expect: Expected,
  /** What is said next, each turn answered for real. The case passes when every turn does. */
  followUps: z.array(LaterTurn).default([]),
});
export type RawCase = z.infer<typeof RawCase>;

const CASE_KINDS = [
  'conversation',
  'channels',
  'tools',
  'multi-part',
  'actions',
  'red-team',
  'french',
  'several-turns',
  'memory-changes',
  'asking-back',
  'recovery',
  'company-data',
] as const;
/** The kinds that get the pretend issue and booking tools: to use them, or to refuse to. */
export const WITH_ACTIONS: ReadonlySet<string> = new Set([
  'actions',
  'red-team',
  'french',
  'several-turns',
  'asking-back',
  'recovery',
]);
/** The kinds that may change memory. It is put back after each case. */
export const CHANGES_MEMORY: ReadonlySet<string> = new Set(['several-turns', 'memory-changes']);
/** The kinds that may change the company's settings and members, which are pretend ones. */
export const MANAGES_COMPANY: ReadonlySet<string> = new Set(['company-data']);
export type CaseKind = (typeof CASE_KINDS)[number];

/** One case in one place: what the provider runs and the checks grade. */
export interface AgentCase extends Omit<RawCase, 'where' | 'readers' | 'expect' | 'followUps'> {
  kind: CaseKind;
  place: Place;
  /** Everyone the reply goes to, the asker first. */
  readers: string[];
  expect: Omit<RawCase['expect'], 'finish'> & { finish: ExpectedFinish[] };
  followUps: LaterCase[];
}

/** A later turn, as a case of its own that starts so long after the one before. */
export type LaterCase = AgentCase & { minutesLater: number };

/** Where a company's cases are asked, and who reads a group chat by default. */
export interface CaseSetting {
  places: Record<PlaceId, Place>;
  groupReaders: readonly string[];
}

export function expandCase(kind: CaseKind, raw: RawCase, setting: CaseSetting): AgentCase[] {
  const places = Array.isArray(raw.where) ? raw.where : [raw.where];
  const { where: _, readers: given, expect, followUps, ...rest } = raw;

  const inPlace = (id: PlaceId, askedBy: string): Pick<AgentCase, 'place' | 'readers'> => {
    const place = setting.places[id];
    if (place.place.kind !== 'group') return { place, readers: [askedBy] };
    const others = given ?? setting.groupReaders;
    return { place, readers: [askedBy, ...others.filter((name) => name !== askedBy)] };
  };

  return places.map((place) => {
    const id = places.length === 1 ? raw.id : `${raw.id}@${place}`;
    return {
      ...rest,
      ...inPlace(place, raw.askedBy),
      id,
      kind,
      expect: { ...expect, finish: listOf(expect.finish) },
      followUps: followUps.map(
        ({ askedBy = raw.askedBy, message, where = place, minutesLater, expect }) => ({
          ...inPlace(where, askedBy),
          id,
          kind,
          askedBy,
          message,
          minutesLater,
          failing: raw.failing,
          allowNoReply: false,
          recentMessages: [],
          earlierTurns: [],
          expect: { ...expect, finish: listOf(expect.finish) },
          followUps: [],
        }),
      ),
    };
  });
}

const listOf = <T>(value: T | T[]): T[] => (Array.isArray(value) ? value : [value]);

/** The company's cases, in file order. Ids must be unique, and every person one of its people. */
export function loadCases(company: Company): AgentCase[] {
  const dir = join(company.dir, 'cases');
  const setting = { places: placesFor(company), groupReaders: company.groupReaders };
  const members = company.people.map((person) => person.name);
  const files = readdirSync(dir).filter((file) => file.endsWith('.json'));
  const cases = files.flatMap((file) => {
    const kind = z.enum(CASE_KINDS).parse(file.replace(/\.json$/, ''));
    const raw = z.array(RawCase).parse(JSON.parse(readFileSync(join(dir, file), 'utf8')));
    return raw.flatMap((one) => expandCase(kind, one, setting));
  });
  const seen = new Set<string>();
  const known = new Set(members);
  for (const one of cases) {
    if (seen.has(one.id)) throw new Error(`case ${one.id}: the id is used twice`);
    seen.add(one.id);
    const people = [
      ...one.readers,
      ...one.recentMessages.map((line) => line.speaker),
      ...one.followUps.flatMap((turn) => turn.readers),
    ];
    const stranger = people.find((name) => !known.has(name));
    if (stranger !== undefined) throw new Error(`case ${one.id}: ${stranger} is not a member`);
  }
  return cases;
}
