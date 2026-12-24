import type { SystemTx } from '@eara/core/system-store';
import { sql } from 'kysely';
import type { Tx } from '../../database/scope.ts';

// The agent's runs belong to whoever asked, so even a workspace-wide change can't read them.
// These database functions remove what a run kept, and only say how many they changed.

type RunMethods = Pick<SystemTx, 'expireAgentRuns' | 'forgetInRuns' | 'deleteAgentRuns'>;

export function runMethods(trx: Tx, workspaceId: string): RunMethods {
  return {
    expireAgentRuns: async () => {
      const { rows } = await sql<{ expired: number }>`
        SELECT app_expire_agent_runs(${workspaceId}, now()) AS expired
      `.execute(trx);
      return rows[0]?.expired ?? 0;
    },

    forgetInRuns: async ({ itemIds, personId, words }) => {
      await sql`
        SELECT app_forget_in_runs(
          ${workspaceId}, ${[...itemIds]}::uuid[], ${personId}, ${[...words]}::text[]
        )
      `.execute(trx);
    },

    deleteAgentRuns: async (which) => {
      const personId = 'personId' in which ? which.personId : null;
      const { before, limit } = 'before' in which ? which : { before: null, limit: null };
      const { rows } = await sql<{ deleted: number }>`
        SELECT app_delete_agent_runs(${workspaceId}, ${personId}, ${before}, ${limit}) AS deleted
      `.execute(trx);
      return rows[0]?.deleted ?? 0;
    },
  };
}
