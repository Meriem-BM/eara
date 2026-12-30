import { createApp } from '@api/app.ts';
import { createAgent, createMayAsk, type QuestionLimits } from '@eara/agent';
import { createRecallClient, createSlackApi, createSlackSignIn } from '@eara/channels';
import type {
  AgentLog,
  ExtractedRecord,
  ReadyThread,
  RecapInput,
  ReplyFeedback,
  ResolveInput,
  ResolveOutput,
  StepInput,
  TranscriptInput,
  WrittenRecap,
} from '@eara/core';
import { EaraError } from '@eara/core';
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
import { openDatabases } from '../db.ts';
import { signedIn, testAuth } from '../mocks/auth.ts';
import {
  citing,
  fakeEmbedder,
  fakeExtractor,
  fakeFollowUps,
  fakeResolver,
  type ScriptedStep,
  scriptedChat,
} from '../mocks/models.ts';
import { fixedClock, sequentialIds, testUuid } from '../mocks/runtime.ts';
import { discord } from '../mocks/services/discord.ts';
import { github } from '../mocks/services/github.ts';
import { calendar } from '../mocks/services/google.ts';
import { meetings, recallFetch } from '../mocks/services/recall.ts';
import { mail, resend } from '../mocks/services/resend.ts';
import { slack, slackFetch } from '../mocks/services/slack.ts';
import { jobRunner, type Settle } from './jobs.ts';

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
  /** Writes the email after a meeting. Null while it's down. */
  recap: null as ((input: RecapInput) => WrittenRecap) | null,
  reset() {
    this.extracted = [];
    this.resolve = () => ({ result: 'new', reason: '' });
    this.agent = abstaining;
    this.recap = null;
  },
};

/** Channel settings for tests, and the Telegram replies the worker would have sent. */
const sent: Array<{ chatId: string; text: string }> = [];
/** What people thought of Eara's replies, as the worker hands it to Langfuse. */
const feedback: ReplyFeedback[] = [];
/** Every job the app queues is created on the app's clock: that day, before any real one. */
const NOW = new Date('2026-12-08T10:00:00Z');
let settle: Settle = async () => {};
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
  /** The next Telegram message to this chat fails to go out. */
  failSendTo: null as string | null,
  /**
   * Runs the work the app queued (replies, mail, meetings), as the worker would. With
   * untilGivenUp, the clock moves an hour whenever nothing is due, so retries run too.
   */
  settle: (options?: Parameters<Settle>[0]) => settle(options),
  /** Turns one thread's buffered messages into memory, as the worker does once it's quiet. */
  drain: (target: ReadyThread) => drain(target),
};

const NO_LIMITS: QuestionLimits = {
  perMinute: Number.POSITIVE_INFINITY,
  perPerson: Number.POSITIVE_INFINITY,
  perCompany: Number.POSITIVE_INFINITY,
  overall: Number.POSITIVE_INFINITY,
};

const NO_FOLLOW_UP = { worthSending: false, reason: 'It is all settled.', drafts: [] };

let idsStart = 0x5000_0;

/** The app on fake models. `agent` scripts the agent's steps, one by one. */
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
      followUps: fakeFollowUps([NO_FOLLOW_UP]).followUps,
      recapWriter: {
        version: 'recap@fake',
        write: async (input) => {
          if (models.recap === null) throw new EaraError('unavailable', 'the writer is down');
          return models.recap(input);
        },
      },
      operations: createPgAgentOperations(appDb),
      jobs: createPgJobQueue(appDb, ids),
      calendar: null,
      assistants,
      directory: createPgAssistantDirectory(appDb),
      members: createPgMemberDirectory(appDb),
      connections,
      clock,
      ids,
      emailCheck: { version: 'email-ask@fake', needsReply: async () => mail.asks },
      invites: createPgMeetingInvites(appDb),
      inviters: createPgMeetingInviteDirectory(appDb),
      telegram: {
        sendMessage: async (chatId, text) => {
          if (channels.failSends > 0 || channels.failSendTo === chatId) {
            channels.failSends = Math.max(channels.failSends - 1, 0);
            channels.failSendTo = null;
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
      discord: { client: discord.client, linkSecret: channels.linkSecret },
      slack: {
        api: createSlackApi({ fetch: slackFetch }),
        installs: createPgSlackDirectory(appDb, slack.key),
      },
    }),
  };
  discord.say = async (message) => {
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
  settle = jobRunner(admin, worker, clock);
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
      dailyMinutes: 120,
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
  channels.failSendTo = null;
  meetings.created.length = 0;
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
