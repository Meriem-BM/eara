import { createApp } from '@api/app.ts';
import type {
  AnswerInput,
  AnswerOutput,
  ExtractedRecord,
  QueryPlan,
  ResolveInput,
  ResolveOutput,
  TranscriptInput,
} from '@eara/core';
import {
  fakeAnswerer,
  fakeEmbedder,
  fakeExtractor,
  fakeQueryPlanner,
  fakeResolver,
  fixedClock,
  sequentialIds,
  testUuid,
} from '@eara/core/testing';
import { createMemoryReader, createMemoryWriter } from '@eara/memory';
import {
  createDatabase,
  createPgMemberDirectory,
  createPgScopedStore,
  pingDatabase,
} from '@eara/storage';
import { createPgSystemStore } from '@eara/storage/system';
import { expect } from 'vitest';
import { z } from 'zod';
import { signedIn, testAuth } from './auth.ts';

// Shared by the end-to-end tests: HTTP → memory → Postgres as app_user and
// memory_worker, with RLS on. Only the models are fakes, set per test.

const env = z
  .object({ DATABASE_ADMIN_URL: z.url(), DATABASE_URL: z.url(), DATABASE_WORKER_URL: z.url() })
  .parse(process.env);

export const id = testUuid;
export const W = id(0x4000_0);
const users = { sara: id(0x4000_1), lina: id(0x4000_2) };
export const people = { sara: id(0x4001_1), lina: id(0x4001_2) };

export const admin = createDatabase(env.DATABASE_ADMIN_URL, { maxConnections: 1 });
const appDb = createDatabase(env.DATABASE_URL, { maxConnections: 2 });
const workerDb = createDatabase(env.DATABASE_WORKER_URL, { maxConnections: 2 });

const defaultPlan = (question: string): QueryPlan => ({
  searchText: question,
  entities: [],
  kinds: [],
  timeRef: {},
  wantsHistory: false,
  wantsWording: false,
});
const abstain = (): AnswerOutput => ({ answer: '', abstained: true, citations: [] });

export const models = {
  extracted: [] as ExtractedRecord[],
  resolve: (_: ResolveInput): ResolveOutput => ({ result: 'new', reason: '' }),
  plan: defaultPlan,
  answer: abstain as (input: AnswerInput) => AnswerOutput,
  reset() {
    this.extracted = [];
    this.resolve = () => ({ result: 'new', reason: '' });
    this.plan = defaultPlan;
    this.answer = abstain;
  },
};

let idsStart = 0x5000_0;

export function app() {
  idsStart += 0x1000; // fresh ids per app instance; rows are removed by workspace between tests
  const scopedStore = createPgScopedStore(appDb);
  const embedder = fakeEmbedder();
  const clock = fixedClock(new Date('2026-12-08T10:00:00Z'));
  const ids = sequentialIds(idsStart);
  return createApp({
    pingDatabase: () => pingDatabase(appDb),
    auth: testAuth(createPgMemberDirectory(appDb)),
    write: createMemoryWriter({
      scopedStore,
      systemStore: createPgSystemStore(workerDb),
      embedder,
      extractor: fakeExtractor((input) => ({
        records: models.extracted.filter((record) => input.episodeText.includes(record.quote)),
      })),
      resolver: fakeResolver((input) => models.resolve(input)),
      clock,
      ids,
    }),
    read: createMemoryReader({
      scopedStore,
      embedder,
      planner: fakeQueryPlanner((question) => models.plan(question)),
      answerer: fakeAnswerer((input) => models.answer(input)),
      clock,
      ids,
    }),
  });
}
export type Api = ReturnType<typeof app>;

const emails: Record<string, string> = {
  [people.sara]: 'api-sara@example.test',
  [people.lina]: 'api-lina@example.test',
};

/** Signed in as that member of Fernway. */
export const headers = (personId: string) => signedIn(W, emails[personId] ?? 'nobody@example.test');

export async function ingest(api: Api, as: string, transcript: TranscriptInput) {
  const response = await api.request('/ingest/transcript', {
    method: 'POST',
    headers: await headers(as),
    body: JSON.stringify(transcript),
  });
  expect(response.status).toBe(200);
  return z
    .object({ threadId: z.uuid() })
    .loose()
    .parse(await response.json());
}

export const meeting = (
  externalId: string,
  attendees: string[],
  text: string,
  startedAt: string,
): TranscriptInput => ({
  externalId,
  title: 'Fernway weekly',
  startedAt,
  attendees: attendees.map((name) => ({ name })),
  turns: [{ speaker: 'Sara Lindqvist', startMs: 0, endMs: 10_000, text }],
});

export const said = (quote: string): ExtractedRecord => ({
  kind: 'decision',
  content: quote,
  quote,
  speaker: 'Sara Lindqvist',
  heldBy: 'group',
  entities: [{ name: 'Launch', kind: 'project' }],
  confidence: 0.9,
});

export async function removeWorkspace() {
  await admin.deleteFrom('workspaces').where('id', '=', W).execute();
  await admin.deleteFrom('users').where('id', 'in', Object.values(users)).execute();
}

/** Fernway with two members, Sara (owner) and Lina, and fresh fake models. */
export async function seedWorkspace() {
  await removeWorkspace();
  models.reset();
  await admin
    .insertInto('users')
    .values([
      { id: users.sara, email: 'api-sara@example.test' },
      { id: users.lina, email: 'api-lina@example.test' },
    ])
    .execute();
  await admin
    .insertInto('workspaces')
    .values({ id: W, name: 'Fernway', owner_id: users.sara })
    .execute();
  await admin
    .insertInto('people')
    .values([
      {
        id: people.sara,
        workspace_id: W,
        user_id: users.sara,
        role: 'owner',
        display_name: 'Sara Lindqvist',
      },
      {
        id: people.lina,
        workspace_id: W,
        user_id: users.lina,
        role: 'member',
        display_name: 'Lina Haddad',
      },
    ])
    .execute();
}

export async function closeDatabases() {
  await removeWorkspace();
  await Promise.all([admin.destroy(), appDb.destroy(), workerDb.destroy()]);
}
