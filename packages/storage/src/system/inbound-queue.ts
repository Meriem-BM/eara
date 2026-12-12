import type { InboundQueue } from '@eara/core';
import { sql } from 'kysely';
import type { Database } from '../connection/db.ts';

/** The worker's view of the buffer across workspaces: which threads are ready, nothing more. */
export function createPgInboundQueue(workerDb: Database): InboundQueue {
  return {
    readyThreads: async (quietBefore, maxBatch) => {
      const { rows } = await sql<{
        workspace_id: string;
        connection_id: string;
        owner_id: string;
        thread_external_id: string;
      }>`SELECT * FROM app_ready_inbound(${quietBefore}, ${maxBatch})`.execute(workerDb);
      return rows.map((row) => ({
        workspaceId: row.workspace_id,
        connectionId: row.connection_id,
        ownerId: row.owner_id,
        threadExternalId: row.thread_external_id,
      }));
    },
  };
}
