import {
  type Agent,
  createAgent,
  createMayAsk,
  createMayLookUp,
  QUESTIONS_PER_MINUTE,
} from '@eara/agent';
import type { Clock, Ids, TeammateMessages, Telemetry } from '@eara/core';
import { createTavilySearch } from '@eara/integrations';
import type { Models } from '@eara/llm';
import type { MemoryReader } from '@eara/memory';
import {
  createPgAgentLog,
  createPgAgentOperations,
  createPgJobQueue,
  createPgQuestionCounter,
  createPgTeamStore,
  createPgWebLookupCounter,
  type Database,
} from '@eara/storage';
import type { VoiceEnv } from './config/env.ts';

interface AgentParts {
  db: Database;
  models: Pick<Models, 'agent' | 'replies' | 'instructions'>;
  reader: MemoryReader;
  telemetry: Telemetry | null;
  clock: Clock;
  ids: Ids;
}

/**
 * The agent that works in the background of a meeting. It is the chats' agent with fewer tools: it
 * reads memory and the web, writes to teammates after a yes, and notes the rest for later.
 */
export function buildAgent(env: VoiceEnv, parts: AgentParts): Agent {
  const { db, models, reader, telemetry, clock, ids } = parts;
  const { TAVILY_API_KEY: apiKey } = env;

  return createAgent({
    model: models.agent,
    replies: models.replies,
    instructions: models.instructions,
    reader,
    teammates: teammateMessages(db, clock, ids),
    log: createPgAgentLog(db),
    operations: createPgAgentOperations(db),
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
    ...(apiKey === undefined ? {} : { web: createTavilySearch({ apiKey, fetch }) }),
    ...(telemetry === null ? {} : { telemetry }),
  });
}

/** The worker delivers them: it is the one connected to every chat. */
function teammateMessages(db: Database, clock: Clock, ids: Ids): TeammateMessages {
  const team = createPgTeamStore(db);
  const jobs = createPgJobQueue(db, ids);
  return {
    members: (scope) => team.memberAddresses(scope),
    send: async ({ workspaceId, personId }, { to, text, meeting, key }) => {
      const payload = { scope: { workspaceId, personId }, to, text, meeting };
      await jobs.enqueue(
        { kind: 'teammate_message', dedupeKey: key, workspaceId, payload },
        clock.now(),
      );
    },
  };
}
