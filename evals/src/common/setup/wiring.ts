import { createAgent, TOOLS } from '@eara/agent';
import type { AgentRequest, AgentRunTrace } from '@eara/core';
import { readDbEnv } from '@eara/db/env';
import { createModels, readLlmEnv } from '@eara/llm';
import { createMemoryEditor, createMemoryReader, createMemoryWriter } from '@eara/memory';
import type { CallLog } from '@eara/prompts';
import {
  createDatabase,
  createPgAgentLog,
  createPgAgentOperations,
  createPgScopedStore,
} from '@eara/storage';
import { createPgSystemStore } from '@eara/storage/system';
import {
  connectAgenticJudge,
  connectAnswerers,
  connectAuthorsJudges,
  connectJudge,
} from '../../judges/graders/connect.ts';
import type { AgentOutcome } from '../types/agent-outcome.ts';
import type { AgentExtras, EvalWiring } from '../types/wiring.ts';
import { createBudget } from '../utils/budget.ts';
import { outcomeOf } from './agent-outcome.ts';
import { createStoryClock } from './clock.ts';
import { confirmRooms } from './confirm-rooms.ts';
import { readJudgeEnv, readTelemetryEnv } from './env.ts';
import { limitedBy } from './limits.ts';
import { recordTurn } from './run-log.ts';
import { recordShown } from './shown-items.ts';
import { atRealTime, watchEvals } from './telemetry.ts';
import { recordCalls } from './tool-calls.ts';

// The evals' composition root: the same adapters as the API, plus a clock that can be moved, what
// the agent's tools showed it, and every model call with its cost.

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
  const [models, judge, agenticJudge, authorsJudges, answerers] = await Promise.all([
    createModels(llmEnv, logCall),
    connectJudge(judgeEnv, llmEnv, logCall),
    connectAgenticJudge(judgeEnv, llmEnv, logCall),
    connectAuthorsJudges(judgeEnv, llmEnv, logCall),
    connectAnswerers(judgeEnv, llmEnv, logCall),
  ]);
  const { within, askWithin } = limitedBy(budget);

  const clock = createStoryClock();
  const db = createDatabase(dbEnv.DATABASE_URL);
  const workerDb = createDatabase(dbEnv.DATABASE_WORKER_URL);
  const scopedStore = createPgScopedStore(db);
  const ids = { uuid: () => crypto.randomUUID() };

  const read = createMemoryReader({ scopedStore, embedder: models.embedder, clock });
  const toolReads = recordShown(read);

  let lastRun: AgentOutcome | null = null;
  let lastTrace: AgentRunTrace | null = null;
  const tracedLast = (): AgentRunTrace | null => lastTrace;
  const watched = watch === null ? null : atRealTime(watch.telemetry);
  const agentLog = createPgAgentLog(db);
  const operations = createPgAgentOperations(db);
  const agentDeps = {
    model: models.agent,
    replies: models.replies,
    instructions: models.instructions,
    reader: toolReads.reader,
    log: agentLog,
    operations,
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
    answerers: {
      transcript: askWithin(answerers.transcript),
      keyword: askWithin(answerers.keyword),
      closedBook: askWithin(answerers.closedBook),
    },
    runAgent: within(async (request: AgentRequest, extras: AgentExtras = {}) => {
      lastTrace = null;
      const { tools = [], changesMemory, ...outside } = extras;
      const calls = recordCalls([...TOOLS, ...tools]);
      const reply = await createAgent({
        ...agentDeps,
        ...outside,
        tools: calls.tools,
        ...(changesMemory === true ? { editor } : {}),
      }).run(request);
      const trace = tracedLast();
      return { reply, trace: trace && { ...trace, steps: calls.putBack(trace.steps) } };
    }),
    recordTurn: (scope, turn) => recordTurn(agentLog, scope, turn),
    confirmRooms: (workspaceId) =>
      confirmRooms(
        { log: agentLog, operations, clock, ids },
        dbEnv.DATABASE_ADMIN_URL,
        workspaceId,
      ),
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
