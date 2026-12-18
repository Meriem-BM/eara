import { createAgent } from '@eara/agent';
import type {
  AgentRunTrace,
  Answer,
  AnswerInput,
  AskInput,
  QueryPlan,
  RetrievedItem,
  Scope,
  Telemetry,
} from '@eara/core';
import { readDbEnv } from '@eara/db/env';
import { createModels, type ModelCallLog, readLlmEnv } from '@eara/llm';
import {
  createMemoryReader,
  createMemoryWriter,
  type MemoryReader,
  type MemoryWriter,
} from '@eara/memory';
import { createAgentLog, createDatabase, createPgScopedStore } from '@eara/storage';
import { createPgSystemStore } from '@eara/storage/system';
import { connectLangfuse, type LangfuseConnection } from '@eara/telemetry';
import { readJudgeEnv, readTelemetryEnv, type TelemetryEnv } from './config/env.ts';
import { connectJudge } from './judge/connect.ts';
import type { Judge } from './judge/judge.ts';
import { outcomeOf } from './runner/agent-outcome.ts';
import { recordShown } from './runner/shown.ts';
import type { AgentOutcome } from './scoring/metrics.ts';

// The evals' composition root, the only evals file allowed to wire the system store
// (see .dependency-cruiser.cjs). Same adapters as apps/api/src/main.ts, plus three
// things only an eval needs: a clock it can move, a record of what the answerer was
// shown, and a log of every model call for cost. Runs and model calls also go to
// Langfuse when its keys are set, words included: eval data is nobody's.

/** Story time: set to a moment, then it runs on, so steps still take the time they take. */
export interface EvalClock {
  now(): Date;
  set(date: Date): void;
}

/** Who answers the questions: ask's fixed pipeline, or the agent loop. */
export type AnswerEngine = 'pipeline' | 'agent';

export interface ModelVersions {
  engine: AnswerEngine;
  extractor: string;
  resolver: string;
  embedder: string;
  planner: string;
  answerer: string;
}

export interface EvalWiring {
  write: MemoryWriter;
  read: MemoryReader;
  /** Asks a question the way the chosen engine answers it. */
  ask(scope: Scope, input: AskInput): Promise<Answer>;
  /** Adapter versions, saved with results and part of the ingest cache key. */
  versions: ModelVersions;
  judge: Judge;
  clock: EvalClock;
  adminUrl: string;
  /** What the last question's answer was drawn from: the answerer's items, or what the agent's tools showed. */
  takeShownItems(): RetrievedItem[];
  /** The plan of the last ask; null when the planner wasn't called (always, for the agent). */
  takePlan(): QueryPlan | null;
  /** Model calls since the last take. */
  takeModelCalls(): ModelCallLog[];
  /** How the last agent run went; null since the last take, or for the pipeline. */
  takeAgentRun(): AgentOutcome | null;
  close(): Promise<void>;
}

export async function wireEval(
  env: NodeJS.ProcessEnv,
  engine: AnswerEngine = 'pipeline',
): Promise<EvalWiring> {
  const dbEnv = readDbEnv();
  const llmEnv = readLlmEnv(env);
  const watch = watchEvals(readTelemetryEnv(env));
  let calls: ModelCallLog[] = [];
  const logCall = (entry: ModelCallLog) => {
    calls.push(entry);
    watch?.telemetry.recordModelCall(entry);
  };
  const [models, judge] = await Promise.all([
    createModels(llmEnv, logCall),
    connectJudge(readJudgeEnv(env), llmEnv, logCall),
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
  let shown: RetrievedItem[] = [];
  let lastPlan: QueryPlan | null = null;
  const planner = {
    version: models.planner.version,
    plan: async (question: string, now: Date) => {
      lastPlan = await models.planner.plan(question, now);
      return lastPlan;
    },
  };
  const answerer = {
    version: models.answerer.version,
    answer: (input: AnswerInput) => {
      shown = input.items;
      return models.answerer.answer(input);
    },
  };

  const db = createDatabase(dbEnv.DATABASE_URL);
  const workerDb = createDatabase(dbEnv.DATABASE_WORKER_URL);
  const scopedStore = createPgScopedStore(db);
  const ids = { uuid: () => crypto.randomUUID() };

  const read = createMemoryReader({
    scopedStore,
    embedder: models.embedder,
    planner,
    answerer,
    clock,
    ids,
  });
  const toolReads = recordShown(read);
  let lastRun: AgentOutcome | null = null;
  const watched = watch === null ? null : atRealTime(watch.telemetry);
  const agent = createAgent({
    model: models.agent,
    reader: toolReads.reader,
    log: createAgentLog(db),
    clock,
    ids,
    telemetry: {
      recordRun: (run) => {
        lastRun = outcomeOf(run);
        watched?.recordRun(run);
      },
      recordModelCall: (call) => watched?.recordModelCall(call),
    },
  });

  return {
    write: createMemoryWriter({
      scopedStore,
      systemStore: createPgSystemStore(workerDb),
      embedder: models.embedder,
      extractor: models.extractor,
      resolver: models.resolver,
      clock,
      ids,
    }),
    read,
    ask: (scope, input) =>
      engine === 'agent'
        ? agent.run({
            scope,
            surface: 'chat',
            origin: 'eval',
            channelRef: null,
            question: input.question,
            ...(input.asOf === undefined ? {} : { asOf: input.asOf }),
            allowNoReply: false,
          })
        : read.ask(scope, input, 'eval'),
    versions: {
      engine,
      extractor: models.extractor.version,
      resolver: models.resolver.version,
      embedder: models.embedder.version,
      planner: models.planner.version,
      answerer: engine === 'agent' ? models.agent.version : models.answerer.version,
    },
    judge,
    clock,
    adminUrl: dbEnv.DATABASE_ADMIN_URL,
    takeShownItems: () => {
      if (engine === 'agent') return toolReads.take();
      const items = shown;
      shown = [];
      return items;
    },
    takePlan: () => {
      const taken = lastPlan;
      lastPlan = null;
      return taken;
    },
    takeAgentRun: () => {
      const taken = lastRun;
      lastRun = null;
      return taken;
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

function watchEvals(env: TelemetryEnv): LangfuseConnection | null {
  const { LANGFUSE_BASE_URL: baseUrl, LANGFUSE_PUBLIC_KEY: publicKey } = env;
  const secretKey = env.LANGFUSE_SECRET_KEY;
  if (!baseUrl || !publicKey || !secretKey) return null;
  return connectLangfuse({ baseUrl, publicKey, secretKey, environment: 'eval', content: 'full' });
}

/** Runs happen in story time (a day in 2026's Fernway story); Langfuse shows them when they ran. */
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
