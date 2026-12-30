import {
  type Agent,
  createAgent,
  createMayAsk,
  createMayLookUp,
  type FollowUpModels,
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
  followUps: FollowUpModels;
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

/** The agent of this app. It only gets the tools whose service is set up. */
export function buildAgent(env: WorkerEnv, parts: AgentParts): Agent {
  const {
    db,
    models,
    followUps,
    read,
    editor,
    log,
    operations,
    team,
    services,
    telemetry,
    clock,
    ids,
  } = parts;
  const { resend, web, github, githubChanges, calendar, calendarBooking, meetings } = services;

  return createAgent({
    model: models.agent,
    replies: models.replies,
    instructions: models.instructions,
    followUps,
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
  });
}
