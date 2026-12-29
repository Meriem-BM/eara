import {
  type Agent,
  ASKS_FIRST,
  createAgent,
  createMayAsk,
  createMayLookUp,
  QUESTIONS_PER_MINUTE,
} from '@eara/agent';
import type { AgentLog, AgentOperations, Clock, Ids, TeamStore, Telemetry } from '@eara/core';
import type { Models } from '@eara/llm';
import type { MemoryEditor, MemoryReader } from '@eara/memory';
import {
  createPgPrivacyControls,
  createPgQuestionCounter,
  createPgWebLookupCounter,
  type Database,
} from '@eara/storage';
import type { WorkerEnv } from './config/env.ts';
import type { Services } from './services.ts';

interface AgentParts {
  db: Database;
  models: Pick<Models, 'agent' | 'replies' | 'instructions'>;
  read: MemoryReader;
  editor: MemoryEditor;
  log: AgentLog;
  operations: AgentOperations;
  team: TeamStore;
  services: Services;
  telemetry: Telemetry | null;
  clock: Clock;
  ids: Ids;
}

interface Agents {
  agent: Agent;
  notesAgent: Agent;
}

/**
 * The agent that answers chats and emails, and the one that does what was noted in a meeting, which
 * always asks before it changes anything. They only get the tools whose service is set up.
 */
export function buildAgents(env: WorkerEnv, parts: AgentParts): Agents {
  const { db, models, read, editor, log, operations, team, services, telemetry, clock, ids } =
    parts;
  const { resend, web, github, githubChanges, calendar, calendarBooking, meetings } = services;

  const deps: Parameters<typeof createAgent>[0] = {
    model: models.agent,
    replies: models.replies,
    instructions: models.instructions,
    reader: read,
    editor,
    data: { privacy: createPgPrivacyControls(db, ids), team, canEmail: resend !== null },
    log,
    operations,
    mayAsk: createMayAsk(createPgQuestionCounter(db), clock, {
      perMinute: QUESTIONS_PER_MINUTE,
      perPerson: env.DAILY_QUESTIONS_PER_PERSON,
      perCompany: env.DAILY_QUESTIONS_PER_COMPANY,
      overall: env.DAILY_QUESTIONS_TOTAL,
    }),
    clock,
    ids,
    mayLookUp: createMayLookUp(
      createPgWebLookupCounter(db),
      clock,
      env.DAILY_WEB_LOOKUPS_PER_COMPANY,
    ),
    ...(web === null ? {} : { web }),
    ...(github === null ? {} : { github }),
    ...(githubChanges === null ? {} : { githubChanges }),
    ...(calendar === null ? {} : { calendar }),
    ...(calendarBooking === null ? {} : { booking: calendarBooking }),
    ...(meetings === null ? {} : { meetings }),
    ...(telemetry === null ? {} : { telemetry }),
  };
  return {
    agent: createAgent(deps),
    notesAgent: createAgent({ ...deps, tools: ASKS_FIRST }),
  };
}
