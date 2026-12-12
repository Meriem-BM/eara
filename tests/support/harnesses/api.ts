import { createApp } from '@api/app.ts';
import { createRecallClient } from '@eara/channels';
import type {
  AnswerInput,
  AnswerOutput,
  ExtractedRecord,
  QueryPlan,
  ResolveInput,
  ResolveOutput,
  TranscriptInput,
} from '@eara/core';
import { createMemoryReader, createMemoryWriter } from '@eara/memory';
import {
  createPgConnectionDirectory,
  createPgMemberDirectory,
  createPgScopedStore,
  pingDatabase,
} from '@eara/storage';
import { createPgSystemStore } from '@eara/storage/system';
import { expect } from 'vitest';
import { z } from 'zod';
import { openDatabases } from '../db.ts';
import { signedIn, testAuth } from '../mocks/auth.ts';
import {
  fakeAnswerer,
  fakeEmbedder,
  fakeExtractor,
  fakeQueryPlanner,
  fakeResolver,
  plan,
} from '../mocks/models.ts';
import { fixedClock, sequentialIds, testUuid } from '../mocks/runtime.ts';

// Shared by the end-to-end tests: HTTP → memory → Postgres as app_user and
// memory_worker, with RLS on. Only the models are fakes, set per test.

export const id = testUuid;
export const W = id(0x4000_0);
const users = { sara: id(0x4000_1), lina: id(0x4000_2) };
export const people = { sara: id(0x4001_1), lina: id(0x4001_2) };

const databases = openDatabases();
export const admin = databases.owner;
const appDb = databases.app;
const workerDb = databases.worker;

const defaultPlan = (question: string): QueryPlan => plan(question);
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

/** Channel settings for tests, and the Telegram replies the app would have sent. */
const sent: Array<{ chatId: string; text: string }> = [];
const later: Array<Promise<void>> = [];
export const channels = {
  inboundSecret: 'inbound-secret-for-tests',
  telegramSecret: 'telegram-secret-for-tests',
  linkSecret: 'link-secret-for-tests-at-least-32-chars',
  botUsername: 'EaraTestBot',
  sent,
  /** Waits for the work the app left for after its response (Telegram replies). */
  settle: async () => {
    await Promise.all(later.splice(0));
  },
};

/** Recall, faked at fetch: the bots created, and the transcript it serves when asked. */
const created: Array<Record<string, unknown> & { metadata?: Record<string, string> }> = [];
export const meetings = {
  webhookSecret: `whsec_${Buffer.from('recall-webhook-secret-for-tests').toString('base64')}`,
  botId: 'bot-test-1',
  created,
};
const recallFetch = async (url: string, init: RequestInit): Promise<Response> => {
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  const path = new URL(url).pathname;
  if (init.method === 'POST' && path === '/api/v1/bot/') {
    created.push(JSON.parse(String(init.body)));
    return json({ id: meetings.botId }, 201);
  }
  if (path === `/api/v1/bot/${meetings.botId}/`) {
    return json({
      id: meetings.botId,
      recordings: [
        {
          media_shortcuts: {
            transcript: { data: { download_url: 'https://files.recall.test/t.json' } },
          },
        },
      ],
    });
  }
  if (url === 'https://files.recall.test/t.json') {
    return json([
      {
        participant: { id: 1, name: 'Sara Lindqvist', email: null },
        words: [
          {
            text: 'Launch moves.',
            start_timestamp: { relative: 3 },
            end_timestamp: { relative: 4 },
          },
        ],
      },
    ]);
  }
  return json({}, 404);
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
        records: models.extracted.filter((record) =>
          input.episode.some((line) => line.text.includes(record.quote)),
        ),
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
    channels: {
      connections: createPgConnectionDirectory(appDb),
      linkSecret: channels.linkSecret,
      clock,
      runLater: (task) => {
        later.push(task());
      },
      telegram: {
        botUsername: channels.botUsername,
        webhookSecret: channels.telegramSecret,
        client: {
          sendMessage: async (chatId, text) => {
            sent.push({ chatId, text });
          },
        },
      },
      email: {
        domain: 'in.eara.test',
        inboundSecret: channels.inboundSecret,
        authservId: 'mx.eara.test',
      },
    },
    meetings: {
      recall: createRecallClient({ apiKey: 'recall-key', region: 'us-east-1', fetch: recallFetch }),
      webhookSecret: meetings.webhookSecret,
      sessionSecret: 'voice-session-secret-for-tests-32ch',
      voice: {
        pageUrl: 'https://voice.eara.test/page',
        realtimeUrl: 'wss://voice.eara.test/recall',
      },
      clock,
      runLater: (task) => {
        later.push(task());
      },
    },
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

export async function removeWorkspace() {
  await admin.deleteFrom('workspaces').where('id', '=', W).execute();
  await admin.deleteFrom('users').where('id', 'in', Object.values(users)).execute();
}

/** Fernway with two members, Sara (owner) and Lina, and fresh fake models. */
export async function seedWorkspace() {
  await removeWorkspace();
  models.reset();
  sent.length = 0;
  created.length = 0;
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
  await databases.close();
}
