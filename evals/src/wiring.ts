import { createAgent } from '@eara/agent';
import type { Answer, AnswerInput, AskInput, QueryPlan, RetrievedItem, Scope } from '@eara/core';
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
import { readJudgeEnv } from './config/env.ts';
import { connectJudge } from './judge/connect.ts';
import type { Judge } from './judge/judge.ts';
import { recordShown } from './runner/shown.ts';

// The evals' composition root, the only evals file allowed to wire the system store
// (see .dependency-cruiser.cjs). Same adapters as apps/api/src/main.ts, plus three
// things only an eval needs: a clock it can move, a record of what the answerer was
// shown, and a log of every model call for cost.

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
  close(): Promise<void>;
}

export async function wireEval(
  env: NodeJS.ProcessEnv,
  engine: AnswerEngine = 'pipeline',
): Promise<EvalWiring> {
  const dbEnv = readDbEnv();
  const llmEnv = readLlmEnv(env);
  let calls: ModelCallLog[] = [];
  const logCall = (entry: ModelCallLog) => {
    calls.push(entry);
  };
  const [models, judge] = await Promise.all([
    createModels(llmEnv, logCall),
    connectJudge(readJudgeEnv(env), llmEnv, logCall),
  ]);

  let current = new Date();
  const clock: EvalClock = {
    now: () => current,
    set: (date) => {
      current = date;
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
  const agent = createAgent({
    model: models.agent,
    reader: toolReads.reader,
    log: createAgentLog(db),
    clock,
    ids,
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
    takeModelCalls: () => {
      const taken = calls;
      calls = [];
      return taken;
    },
    close: async () => {
      await Promise.all([db.destroy(), workerDb.destroy()]);
    },
  };
}
