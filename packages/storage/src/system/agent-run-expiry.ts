import type { AgentRunExpiry } from '@eara/core';
import { sql } from 'kysely';
import type { Database } from '../connection/db.ts';

/** AgentRunExpiry over the memory_worker connection: one function, across every workspace. */
export function createAgentRunExpiry(db: Database): AgentRunExpiry {
  return {
    expireBefore: async (now) => {
      const { rows } = await sql<{
        expired: number;
      }>`SELECT app_expire_agent_runs(NULL, ${now}) AS expired`.execute(db);
      return rows[0]?.expired ?? 0;
    },
  };
}
