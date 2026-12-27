import { createApp } from '@api/app.ts';
import { createAgent, createMayAsk, type QuestionLimits } from '@eara/agent';
import {
  createRecallClient,
  createSlackApi,
  createSlackSignIn,
  type ReceivedEmail,
  type ResendClient,
} from '@eara/channels';
import type {
  AgentLog,
  DiscordMessageJob,
  ExtractedRecord,
  OutgoingEmail,
  ReadyThread,
  ReplyFeedback,
  ResolveInput,
  ResolveOutput,
  StepInput,
  TranscriptInput,
} from '@eara/core';
import { EaraError } from '@eara/core';
import type { GithubSignIn, GoogleClient } from '@eara/integrations';
import { createMemoryReader, createMemoryWriter, type MemoryWriter } from '@eara/memory';
import {
  createPgAgentLog,
  createPgAgentOperations,
  createPgAssistantDirectory,
  createPgAssistantStore,
  createPgCalendarAccounts,
  createPgConnectionDirectory,
  createPgInviteStore,
  createPgJobQueue,
  createPgMeetingInviteDirectory,
  createPgMeetingInvites,
  createPgMemberDirectory,
  createPgQuestionCounter,
  createPgScopedStore,
  createPgSlackDirectory,
  createPgSlackInstalls,
  createPgTeamStore,
  createPgToolConnections,
  createPgWorkspaceDirectory,
  pingDatabase,
} from '@eara/storage';
import { createPgJobStore, createPgSystemStore } from '@eara/storage/system';
import { createHandlers } from '@worker/jobs/handlers.ts';
import { retryWait } from '@worker/jobs/retry.ts';
import { giveUpJob, tryJob } from '@worker/jobs/run.ts';
import { openDatabases } from '../db.ts';
import { signedIn, testAuth } from '../mocks/auth.ts';
import {
  citing,
  fakeEmbedder,
  fakeExtractor,
  fakeResolver,
  type ScriptedStep,
  scriptedChat,
} from '../mocks/models.ts';
import { fixedClock, sequentialIds, testUuid } from '../mocks/runtime.ts';

// Shared by the end-to-end tests: HTTP → memory → Postgres as app_user and
// memory_worker, with RLS on. Only the models are fakes, set per test.

const id = testUuid;
export const W = id(0x4000_0);
const users = { sara: id(0x4000_1), lina: id(0x4000_2) };
export const people = { sara: id(0x4001_1), lina: id(0x4001_2) };

const databases = openDatabases();
export const admin = databases.owner;
const appDb = databases.app;
const workerDb = databases.worker;

/** Looks in memory, and finds nothing that answers. */
const abstaining = citing('', 'nothing says this');

export const models = {
  extracted: [] as ExtractedRecord[],
  resolve: (_: ResolveInput): ResolveOutput => ({ result: 'new', reason: '' }),
  /** What the agent does at each step, unless the app is given steps of its own. */
  agent: abstaining,
  reset() {
    this.extracted = [];
    this.resolve = () => ({ result: 'new', reason: '' });
    this.agent = abstaining;
  },
};

/** Channel settings for tests, and the Telegram replies the worker would have sent. */
const sent: Array<{ chatId: string; text: string }> = [];
/** What people thought of Eara's replies, as the worker hands it to Langfuse. */
const feedback: ReplyFeedback[] = [];
/** Every job the app queues is created on the app's clock: that day, before any real one. */
const NOW = new Date('2026-12-08T10:00:00Z');
let settle: (options?: { untilGivenUp?: boolean }) => Promise<void> = async () => {};
let remember: MemoryWriter['ingestTranscript'];
let drain: (target: ReadyThread) => Promise<void> = async () => {};
export const channels = {
  telegramSecret: 'telegram-secret-for-tests',
  linkSecret: 'link-secret-for-tests-at-least-32-chars',
  botUsername: 'EaraTestBot',
  sent,
  feedback,
  /** How many times saving which message a reply went out as fails next, as a database might. */
  failReplyRecords: 0,
  /** How many Telegram messages fail to go out next. */
  failSends: 0,
  /**
   * Runs the work the app queued (replies, mail, meetings), as the worker would. With
   * untilGivenUp, the clock moves an hour whenever nothing is due, so retries run too.
   */
  settle: (options?: { untilGivenUp?: boolean }) => settle(options),
  /** Turns one thread's buffered messages into memory, as the worker does once it's quiet. */
  drain: (target: ReadyThread) => drain(target),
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

/**
 * Resend, faked: the emails it would serve by id, what it sent, and the ask check's
 * verdict. A key it has sent before is not sent again, as Resend does.
 */
const received = new Map<string, ReceivedEmail>();
const outbox: OutgoingEmail[] = [];
const resend: ResendClient = {
  receivedEmail: async (emailId) => {
    const email = received.get(emailId);
    if (email === undefined) throw new EaraError('channel_unavailable', 'resend: not_found');
    return email;
  },
  send: async (email) => {
    if (mail.failSends > 0) {
      mail.failSends -= 1;
      throw new EaraError('channel_unavailable', 'resend: application_error');
    }
    if (outbox.some((sentEmail) => sentEmail.idempotencyKey === email.idempotencyKey)) {
      return 'already_sent';
    }
    outbox.push(email);
    return 'sent';
  },
};
export const mail = {
  /** Eara's one address, which everyone writes to. */
  address: 'eara@mail.eara.test',
  contact: { address: 'hello@mail.eara.test', forwardTo: 'founder@example.test' },
  webhookSecret: `whsec_${Buffer.from('resend-webhook-secret-for-tests').toString('base64')}`,
  received,
  outbox,
  asks: false,
  /** How many sends fail before Resend works again. */
  failSends: 0,
  reset() {
    received.clear();
    outbox.length = 0;
    this.asks = false;
    this.failSends = 0;
  },
};

/**
 * Slack, faked at fetch so the real client runs: its people, who is in which channel,
 * what Eara posted, and the tokens taken back.
 */
const slackPosts: Array<{ channel: string; text: string; threadTs?: string }> = [];
export const slack = {
  key: Buffer.alloc(32, 5),
  stateKey: Buffer.alloc(32, 6),
  signingSecret: 'slack-signing-secret-for-tests',
  token: 'xoxb-test',
  users: {} as Record<string, { name: string; email?: string; bot?: boolean }>,
  members: {} as Record<string, string[]>,
  /** Each channel's messages, newest first, as Slack lists them. */
  history: {} as Record<string, Array<{ user: string; text: string; ts: string }>>,
  posts: slackPosts,
  revoked: [] as string[],
  reset() {
    this.users = {};
    this.members = {};
    this.history = {};
    slackPosts.length = 0;
    this.revoked.length = 0;
  },
};
const slackFetch = async (url: string, init: RequestInit): Promise<Response> => {
  const method = new URL(url).pathname.replace('/api/', '');
  const form = new URLSearchParams(String(init.body));
  const field = (name: string) => form.get(name) ?? '';
  const ok = (body: object = {}) => Response.json({ ok: true, ...body });
  if (method === 'oauth.v2.access') {
    if (field('code') !== 'good-code') return Response.json({ ok: false, error: 'invalid_code' });
    return ok({
      access_token: slack.token,
      bot_user_id: 'U0EARA',
      team: { id: 'T1', name: 'Fernway' },
      authed_user: { id: 'U_SARA' },
    });
  }
  if (new Headers(init.headers).get('authorization') !== `Bearer ${slack.token}`) {
    return Response.json({ ok: false, error: 'invalid_auth' });
  }
  switch (method) {
    case 'auth.revoke':
      slack.revoked.push(slack.token);
      return ok();
    case 'users.info': {
      const user = slack.users[field('user')];
      if (user === undefined) return Response.json({ ok: false, error: 'user_not_found' });
      const profile = { real_name: user.name, ...(user.email ? { email: user.email } : {}) };
      return ok({ user: { name: user.name, is_bot: user.bot === true, profile } });
    }
    case 'conversations.info':
      return ok({ channel: { name: 'general' } });
    case 'conversations.members':
      return ok({ members: slack.members[field('channel')] ?? [] });
    case 'conversations.history':
      return ok({ messages: slack.history[field('channel')] ?? [] });
    case 'conversations.open':
      return ok({ channel: { id: `D-${field('users')}` } });
    case 'chat.postMessage': {
      const threadTs = form.get('thread_ts');
      slackPosts.push({
        channel: field('channel'),
        text: field('text'),
        ...(threadTs === null ? {} : { threadTs }),
      });
      return ok({ ts: `1796115700.00${slackPosts.length}` });
    }
    default:
      return Response.json({ ok: false, error: 'unknown_method' });
  }
};

/** Discord, faked at the client: what the bot sent where. Messages arrive as the Gateway queues them. */
let queueDiscord: (message: DiscordMessageJob) => Promise<void> = async () => {};
export const discord = {
  sent: [] as Array<{ channelId: string; text: string }>,
  /** What the Gateway would queue for this message; runs the job. */
  say: (message: DiscordMessageJob) => queueDiscord(message),
  applicationId: '1234567890',
};

/** Google, faked at the client: what the sign-in returns, and what was revoked. */
const revoked: string[] = [];
export const calendar = {
  key: Buffer.alloc(32, 7),
  stateKey: Buffer.alloc(32, 9),
  revoked,
  /** Revoking at Google fails (it's down). */
  revokeFails: false,
  /** Whether the person lets Eara add events, not only read them. */
  canWrite: true,
  google: {
    authUrl: (state: string) => `https://accounts.google.test/auth?state=${state}`,
    exchange: async (
      code: string,
    ): Promise<{ refreshToken: string; email: string; canWrite: boolean }> => ({
      refreshToken: `refresh-${code}`,
      email: 'sara@gmail.test',
      canWrite: calendar.canWrite,
    }),
    accessToken: async (refreshToken: string) => `access-${refreshToken}`,
    revoke: async (refreshToken: string) => {
      if (calendar.revokeFails) throw new EaraError('channel_unavailable', 'Google is down');
      revoked.push(refreshToken);
    },
    events: async () => [],
    insertEvent: async () => {
      throw new Error('not in these tests');
    },
    eventById: async () => null,
  } satisfies GoogleClient,
  reset() {
    revoked.length = 0;
    this.revokeFails = false;
    this.canWrite = true;
  },
};

/** GitHub, faked at the sign-in: each code gives its own account. */
export const github = {
  key: Buffer.alloc(32, 5),
  stateKey: Buffer.alloc(32, 6),
  revoked: [] as string[],
  signIn: {
    authUrl: (state: string, verifier: string) =>
      `https://github.test/authorize?state=${state}&verifier=${verifier}`,
    exchange: async (code: string, verifier: string) => ({
      account: `${code}-account`,
      accessToken: `access-${verifier}`,
      refreshToken: 'refresh',
      expiresAt: new Date('2026-12-08T18:00:00Z'),
    }),
    renew: async () => null,
    revoke: async (accessToken: string) => {
      github.revoked.push(accessToken);
    },
  } satisfies GithubSignIn,
};

const NO_LIMITS: QuestionLimits = {
  perMinute: Number.POSITIVE_INFINITY,
  perPerson: Number.POSITIVE_INFINITY,
  perCompany: Number.POSITIVE_INFINITY,
  overall: Number.POSITIVE_INFINITY,
};

let idsStart = 0x5000_0;

/** The app on fake models; `agent` scripts the agent's steps, one by one. */
export function app(
  options: { agent?: ScriptedStep[]; calendar?: boolean; limits?: Partial<QuestionLimits> } = {},
) {
  idsStart += 0x1000; // fresh ids per app instance; rows are removed by workspace between tests
  const scopedStore = createPgScopedStore(appDb);
  const embedder = fakeEmbedder();
  const clock = fixedClock(NOW);
  const ids = sequentialIds(idsStart);
  const read = createMemoryReader({
    scopedStore,
    embedder,
    clock,
  });
  const mayAsk = createMayAsk(createPgQuestionCounter(appDb), clock, {
    ...NO_LIMITS,
    ...options.limits,
  });
  const steps = options.agent ?? [(input: StepInput) => models.agent(input)];
  const agent = createAgent({
    model: scriptedChat(...steps).model,
    reader: read,
    log: createPgAgentLog(appDb),
    operations: createPgAgentOperations(appDb),
    mayAsk,
    clock,
    ids,
  });
  const write = createMemoryWriter({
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
  });
  const recall = createRecallClient({
    apiKey: 'recall-key',
    region: 'us-east-1',
    fetch: recallFetch,
  });
  const assistants = createPgAssistantStore(appDb);
  const connections = createPgConnectionDirectory(appDb);
  // The worker's side, wired as the worker wires it.
  const worker = {
    store: createPgJobStore(workerDb),
    clock,
    handlers: createHandlers({
      write,
      read,
      // Nobody is removed here.
      owedExports: { isOwed: async () => false, sent: async () => {}, queueAgain: async () => {} },
      agentLog: failingReplyRecords(createPgAgentLog(appDb)),
      telemetry: { recordFeedback: (given) => feedback.push(given) },
      agent,
      calendar: null,
      assistants,
      directory: createPgAssistantDirectory(appDb),
      members: createPgMemberDirectory(appDb),
      connections,
      clock,
      emailCheck: { version: 'email-ask@fake', needsReply: async () => mail.asks },
      invites: createPgMeetingInvites(appDb),
      inviters: createPgMeetingInviteDirectory(appDb),
      telegram: {
        sendMessage: async (chatId, text) => {
          if (channels.failSends > 0) {
            channels.failSends -= 1;
            throw new EaraError('channel_unavailable', 'telegram is down');
          }
          sent.push({ chatId, text });
          return String(sent.length);
        },
      },
      email: { client: resend, address: mail.address, contact: mail.contact },
      signUps: {
        linkFor: async (email, next) =>
          `https://clerk.test/${email}?next=${encodeURIComponent(next)}`,
      },
      appUrl: 'https://app.eara.test',
      recall,
      joinsMeetings: true,
      team: createPgTeamStore(appDb),
      discord: {
        client: {
          send: async (channelId, text) => {
            discord.sent.push({ channelId, text });
            return `m-${discord.sent.length}`;
          },
          openDm: async (userId) => `dm-${userId}`,
          history: async () => [],
        },
        linkSecret: channels.linkSecret,
      },
      slack: {
        api: createSlackApi({ fetch: slackFetch }),
        installs: createPgSlackDirectory(appDb, slack.key),
      },
    }),
  };
  queueDiscord = async (message) => {
    await createPgJobQueue(appDb, ids).enqueue(
      {
        kind: 'discord_message',
        dedupeKey: message.messageId,
        workspaceId: null,
        payload: message,
      },
      clock.now(),
    );
    await settle();
  };
  remember = write.ingestTranscript;
  drain = async (target) => {
    await write.drainThread(target);
  };
  // The worker's own tries, without the engine that spaces them out: its real waits are too
  // long for a test, so the clock moves instead.
  const waiting = new Map<string, { tries: number; due: Date }>();
  const nextDue = async () => {
    const pending = await admin
      .selectFrom('jobs')
      .select('id')
      .where('status', '=', 'pending')
      .orderBy('created_at')
      .orderBy('id')
      .execute();
    return pending.find(({ id }) => (waiting.get(id)?.due ?? clock.now()) <= clock.now())?.id;
  };
  const runJob = async (id: string) => {
    const tries = (waiting.get(id)?.tries ?? 0) + 1;
    const error = await tryJob(worker, id);
    if (error === null) return;
    const wait = retryWait(error, tries);
    if (wait === null) await giveUpJob(worker, id, error);
    else waiting.set(id, { tries, due: new Date(clock.now().getTime() + wait) });
  };
  settle = async (options) => {
    let idle = 0;
    for (let pass = 0; pass < 200; pass += 1) {
      const id = await nextDue();
      if (id !== undefined) {
        idle = 0;
        await runJob(id);
        continue;
      }
      // Past the longest wait between tries, a few times over.
      if (options?.untilGivenUp !== true || idle >= 3) return;
      idle += 1;
      clock.advanceMs(60 * 60_000);
    }
  };
  return createApp({
    pingDatabase: () => pingDatabase(appDb),
    auth: testAuth(createPgMemberDirectory(appDb)),
    write,
    read,
    agent,
    agentLog: createPgAgentLog(appDb),
    assistants,
    channels: {
      connections,
      linkSecret: channels.linkSecret,
      clock,
      jobs: createPgJobQueue(appDb, ids),
      telegram: {
        botUsername: channels.botUsername,
        channelsUrl: 'https://app.eara.test/home/channels',
        webhookSecret: channels.telegramSecret,
      },
      discord: { applicationId: discord.applicationId },
      resend: { webhookSecret: mail.webhookSecret },
    },
    meetings: {
      recall,
      webhookSecret: meetings.webhookSecret,
      sessionSecret: 'voice-session-secret-for-tests-32ch',
      voice: {
        pageUrl: 'https://voice.eara.test/page',
        realtimeUrl: 'wss://voice.eara.test/recall',
      },
      clock,
      jobs: createPgJobQueue(appDb, ids),
      assistants: createPgAssistantStore(appDb),
    },
    github: {
      connections: createPgToolConnections(appDb, github.key, 'github'),
      signIn: github.signIn,
      stateKey: github.stateKey,
      repositoriesUrl: 'https://github.test/apps/eara/installations/new',
      clock,
    },
    calendar:
      options.calendar === false
        ? null
        : {
            accounts: createPgCalendarAccounts(appDb, calendar.key),
            google: calendar.google,
            stateKey: calendar.stateKey,
            clock,
          },
    onboarding: {
      directory: createPgWorkspaceDirectory(appDb),
      invites: createPgInviteStore(appDb),
      team: createPgTeamStore(appDb),
      connections,
      jobs: createPgJobQueue(appDb, ids),
      clock,
      ids,
      emailAddress: mail.address,
    },
    slack: {
      installs: createPgSlackInstalls(appDb, slack.key),
      signIn: createSlackSignIn({
        clientId: 'slack-client',
        clientSecret: 'slack-secret',
        redirectUrl: 'https://app.eara.test/slack/callback',
        fetch: slackFetch,
      }),
      signingSecret: slack.signingSecret,
      stateKey: slack.stateKey,
      assistants,
      jobs: createPgJobQueue(appDb, ids),
      clock,
    },
    offeredChannels: {
      telegram: true,
      slack: true,
      discord: true,
      email: true,
      meetings: false,
      calendar: true,
      github: true,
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

/** Remembers a meeting in that member's name, as the worker does with Recall's. After `app()`. */
export const ingest = (as: string, transcript: TranscriptInput) =>
  remember({ workspaceId: W, personId: as }, transcript);

async function removeWorkspace() {
  // Jobs not yet tied to the workspace (an unread email, a reply to an unlinked chat).
  await admin
    .deleteFrom('jobs')
    .where('created_at', '>=', NOW)
    .where('created_at', '<', new Date(NOW.getTime() + 24 * 60 * 60_000))
    .execute();
  await admin.deleteFrom('workspaces').where('id', '=', W).execute();
  await admin.deleteFrom('users').where('id', 'in', Object.values(users)).execute();
}

/** Fernway with two members, Sara (owner) and Lina, and fresh fake models. */
export async function seedWorkspace() {
  await removeWorkspace();
  models.reset();
  mail.reset();
  slack.reset();
  discord.sent.length = 0;
  sent.length = 0;
  feedback.length = 0;
  channels.failReplyRecords = 0;
  channels.failSends = 0;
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

/** The run log, with `recordReply` failing as many times as the test asks. */
function failingReplyRecords(log: AgentLog): AgentLog {
  return {
    ...log,
    recordReply: async (scope, runId, replyRef) => {
      if (channels.failReplyRecords > 0) {
        channels.failReplyRecords -= 1;
        throw new Error('the database went away');
      }
      await log.recordReply(scope, runId, replyRef);
    },
  };
}
