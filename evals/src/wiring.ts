import { type AgentDeps, createAgent, TOOLS, type Tool } from '@eara/agent';
import type {
  AgentOrigin,
  AgentReply,
  AgentRequest,
  AgentRunTrace,
  Answer,
  CalendarReader,
  GithubReader,
  RetrievedItem,
  Scope,
  Telemetry,
  VoiceAnswerer,
  WebSearch,
} from '@eara/core';
import { readDbEnv } from '@eara/db/env';
import { createModels, type PromptedModel, readLlmEnv } from '@eara/llm';
import {
  createMemoryEditor,
  createMemoryReader,
  createMemoryWriter,
  type MemoryReader,
  type MemoryWriter,
} from '@eara/memory';
import type { CallLog } from '@eara/prompts';
import {
  createDatabase,
  createPgAgentLog,
  createPgAgentOperations,
  createPgScopedStore,
} from '@eara/storage';
import { createPgSystemStore } from '@eara/storage/system';
import { connectLangfuseFromEnv, type LangfuseConnection, type Score } from '@eara/telemetry';
import { readJudgeEnv, readTelemetryEnv, type TelemetryEnv } from './config/env.ts';
import type { AgenticJudge } from './judge/agentic.ts';
import type { AuthorsJudges } from './judge/authors.ts';
import {
  connectAgenticJudge,
  connectAuthorsJudges,
  connectJudge,
  connectKeywordAnswerer,
  connectTranscriptAnswerer,
} from './judge/connect.ts';
import type { Judge } from './judge/judge.ts';
import { outcomeOf } from './runner/agent-outcome.ts';
import { type Budget, createBudget } from './runner/budget.ts';
import { recordShown } from './runner/shown.ts';
import type { AgentOutcome } from './scoring/metrics.ts';

// The evals' composition root, the only evals file allowed to wire the system store
// (see .dependency-cruiser.cjs). Same adapters as apps/api/src/main.ts, plus three
// things only an eval needs: a clock it can move, a record of what the agent's tools
// showed it, and a log of every model call for cost. Runs and model calls also go to
// Langfuse when its keys are set, words included: eval data is nobody's.

/** Story time: set to a moment, then it runs on, so steps still take the time they take. */
export interface EvalClock {
  now(): Date;
  set(date: Date): void;
}

/** A question as a member asks it. `asOf` when it is about a past day. */
export interface AskedQuestion {
  question: string;
  asOf?: Date;
}

export interface ModelVersions {
  extractor: string;
  resolver: string;
  embedder: string;
  agent: string;
}

export interface EvalWiring {
  write: MemoryWriter;
  read: MemoryReader;
  /** Asks a question in a chat, as a member would. */
  ask(scope: Scope, asked: AskedQuestion): Promise<Answer>;
  /** Adapter versions, saved with results and part of the ingest cache key. */
  versions: ModelVersions;
  judge: Judge;
  /** The public benchmarks' own. */
  authorsJudges: AuthorsJudges;
  /** What this run may cost. Reading and asking stop once it is spent. */
  budget: Budget;
  clock: EvalClock;
  adminUrl: string;
  /** What the agent's tools showed it since the last take: what its answer was drawn from. */
  takeShownItems(): RetrievedItem[];
  /** Model calls since the last take. */
  takeModelCalls(): CallLog[];
  /** How the last agent run went. Null when none has since the last take. */
  takeAgentRun(): AgentOutcome | null;
  /** The judges of agent runs: plan, task, channel, question. */
  agenticJudge: AgenticJudge;
  /** What a live meeting uses instead of the agent, once it has searched. */
  voiceAnswerer: VoiceAnswerer;
  /** One model call with transcript lines and no tools, to compare Eara with. */
  transcriptAnswerer: PromptedModel;
  /** The same from what a benchmark's keyword search found. */
  keywordAnswerer: PromptedModel;
  /** One agent run, with tools and a calendar of its own if given, and its whole trace. */
  runAgent(request: AgentRequest, extras?: AgentExtras): Promise<TracedReply>;
  /** An earlier turn in the run log, as if the agent had answered it then. */
  recordTurn(scope: Scope, turn: EarlierTurn): Promise<void>;
  /** Scores on runs' traces in Langfuse. Dropped when it isn't connected. */
  score(scores: readonly Score[]): void;
  close(): Promise<void>;
}

export interface AgentExtras {
  /** Added to the agent's own tools. */
  tools?: readonly Tool[];
  calendar?: CalendarReader;
  web?: WebSearch;
  github?: GithubReader;
  /** It may correct, forget and merge. Put the workspace back afterwards. */
  changesMemory?: boolean;
  /** The company settings and members it may manage. */
  data?: NonNullable<AgentDeps['data']>;
}

export interface TracedReply {
  reply: AgentReply;
  /** Null only when the run never reached its end. */
  trace: AgentRunTrace | null;
}

export interface EarlierTurn {
  question: string;
  answer: string;
  origin: AgentOrigin;
  channelRef: string | null;
  at: Date;
}

export async function wireEval(env: NodeJS.ProcessEnv): Promise<EvalWiring> {
  const dbEnv = readDbEnv();
  const llmEnv = readLlmEnv(env);
  const watch = watchEvals(readTelemetryEnv(env));
  const judgeEnv = readJudgeEnv(env);
  const budget = createBudget(judgeEnv.EVALS_MAX_COST_USD);
  let calls: CallLog[] = [];
  const logCall = (entry: CallLog) => {
    calls.push(entry);
    budget.add(entry);
    watch?.telemetry.recordModelCall(entry);
  };
  const [models, judge, agenticJudge, authorsJudges, transcriptAnswerer, keywordAnswerer] =
    await Promise.all([
      createModels(llmEnv, logCall),
      connectJudge(judgeEnv, llmEnv, logCall),
      connectAgenticJudge(judgeEnv, llmEnv, logCall),
      connectAuthorsJudges(judgeEnv, llmEnv, logCall),
      connectTranscriptAnswerer(judgeEnv, llmEnv, logCall),
      connectKeywordAnswerer(judgeEnv, llmEnv, logCall),
    ]);

  let current = new Date();
  let setAt = performance.now();
  const clock: EvalClock = {
    now: () => new Date(current.getTime() + Math.round(performance.now() - setAt)),
    set: (date) => {
      current = date;
      setAt = performance.now();
    },
  };

  const db = createDatabase(dbEnv.DATABASE_URL);
  const workerDb = createDatabase(dbEnv.DATABASE_WORKER_URL);
  const scopedStore = createPgScopedStore(db);
  const ids = { uuid: () => crypto.randomUUID() };

  const read = createMemoryReader({
    scopedStore,
    embedder: models.embedder,
    clock,
  });
  const toolReads = recordShown(read);
  let lastRun: AgentOutcome | null = null;
  let lastTrace: AgentRunTrace | null = null;
  const watched = watch === null ? null : atRealTime(watch.telemetry);
  const agentLog = createPgAgentLog(db);
  const agentDeps = {
    model: models.agent,
    replies: models.replies,
    instructions: models.instructions,
    reader: toolReads.reader,
    log: agentLog,
    operations: createPgAgentOperations(db),
    clock,
    ids,
    telemetry: {
      recordRun: (run: AgentRunTrace) => {
        lastRun = outcomeOf(run);
        lastTrace = run;
        watched?.recordRun(run);
      },
    },
  };
  const agent = createAgent(agentDeps);
  const writeDeps = {
    scopedStore,
    systemStore: createPgSystemStore(workerDb),
    embedder: models.embedder,
    extractor: models.extractor,
    resolver: models.resolver,
    clock,
    ids,
  };
  const editor = createMemoryEditor(writeDeps);
  const write = createMemoryWriter(writeDeps);
  /** Each of these first checks that there is money left. */
  const within =
    <A extends unknown[], R>(work: (...args: A) => Promise<R>) =>
    async (...args: A): Promise<R> => {
      budget.check();
      return work(...args);
    };
  const askWithin = (model: PromptedModel): PromptedModel => ({
    version: model.version,
    ask: (message, schema) => within(() => model.ask(message, schema))(),
  });

  return {
    write: {
      ...write,
      ingestTranscript: within(write.ingestTranscript),
      ingestConversation: within(write.ingestConversation),
    },
    read,
    ask: within((scope, asked) =>
      agent.run({ scope, surface: 'chat', origin: 'eval', channelRef: null, ...asked }),
    ),
    versions: {
      extractor: models.extractor.version,
      resolver: models.resolver.version,
      embedder: models.embedder.version,
      agent: models.agent.version,
    },
    judge,
    authorsJudges,
    budget,
    clock,
    adminUrl: dbEnv.DATABASE_ADMIN_URL,
    takeShownItems: toolReads.take,
    takeAgentRun: () => {
      const taken = lastRun;
      lastRun = null;
      return taken;
    },
    agenticJudge,
    voiceAnswerer: models.voiceAnswerer,
    transcriptAnswerer: askWithin(transcriptAnswerer),
    keywordAnswerer: askWithin(keywordAnswerer),
    runAgent: within(async (request: AgentRequest, extras: AgentExtras = {}) => {
      lastTrace = null;
      const reply = await createAgent({
        ...agentDeps,
        tools: [...TOOLS, ...(extras.tools ?? [])],
        ...(extras.calendar === undefined ? {} : { calendar: extras.calendar }),
        ...(extras.web === undefined ? {} : { web: extras.web }),
        ...(extras.github === undefined ? {} : { github: extras.github }),
        ...(extras.changesMemory === true ? { editor } : {}),
        ...(extras.data === undefined ? {} : { data: extras.data }),
      }).run(request);
      return { reply, trace: lastTrace };
    }),
    recordTurn: async (scope, turn) => {
      const id = ids.uuid();
      await agentLog.startRun(scope, {
        id,
        surface: 'chat',
        origin: turn.origin,
        channelRef: turn.channelRef,
        question: turn.question,
        model: 'eval:earlier-turn',
        createdAt: turn.at,
        requestKey: null,
      });
      await agentLog.finishRun(scope, id, {
        status: 'completed',
        outcome: 'answered',
        answer: turn.answer,
        citations: [],
        steps: 0,
        inputTokens: 0,
        outputTokens: 0,
        costUsd: null,
        latencyMs: 0,
        finishedAt: turn.at,
      });
    },
    score: (scores) => {
      for (const score of scores) watch?.score(score);
    },
    takeModelCalls: () => {
      const taken = calls;
      calls = [];
      return taken;
    },
    close: async () => {
      await Promise.all([db.destroy(), workerDb.destroy(), watch?.shutdown()]);
    },
  };
}

/** Eval runs carry their words: the data is made up, nobody's real words. */
const watchEvals = (env: TelemetryEnv): LangfuseConnection | null =>
  connectLangfuseFromEnv({ ...env, TELEMETRY_ENVIRONMENT: 'eval', TELEMETRY_CONTENT: 'full' });

/** Runs happen in story time (a day in 2026's Fernway story). Langfuse shows them when they ran. */
const atRealTime = (telemetry: Telemetry): Telemetry => ({
  ...telemetry,
  recordRun: (run: AgentRunTrace) => {
    const shift = Date.now() - run.finishedAt.getTime();
    const moved = (date: Date) => new Date(date.getTime() + shift);
    telemetry.recordRun({
      ...run,
      startedAt: moved(run.startedAt),
      finishedAt: moved(run.finishedAt),
      steps: run.steps.map((step) => ({ ...step, startedAt: moved(step.startedAt) })),
    });
  },
});
