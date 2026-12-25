import type { SystemStore, SystemTx } from '@eara/core/system-store';
import { sql } from 'kysely';
import type { Database } from '../../database/connect.ts';
import { runInSystemScope, type Tx } from '../../database/scope.ts';
import { audienceMethods } from './audiences.ts';
import { entityMethods } from './entities.ts';
import { erasingMethods } from './erasing.ts';
import { inboxMethods } from './inbox.ts';
import { mergingMethods } from './merging.ts';
import { peopleMethods } from './people.ts';
import { recordMethods } from './records.ts';
import { runMethods } from './runs.ts';
import { threadMethods } from './threads.ts';

/** Saves and forgets memory for a whole workspace (memory_worker). */
export function createPgSystemStore(workerDb: Database): SystemStore {
  return {
    withSystemScope: (workspaceId, fn) =>
      runInSystemScope(workerDb, workspaceId, (trx) => fn(systemTx(trx, workspaceId))),
  };
}

/**
 * Row-level security already keeps every query to one workspace. The queries ask for it too,
 * so Postgres can use the workspace indexes.
 */
function systemTx(trx: Tx, workspaceId: string): SystemTx {
  return {
    workspaceId,

    lockWorkspaceForWrite: async () => {
      // Postgres lets go of it when the transaction ends.
      await sql`SELECT pg_advisory_xact_lock(hashtextextended(${workspaceId}, 0))`.execute(trx);
    },

    ...peopleMethods(trx, workspaceId),
    ...audienceMethods(trx, workspaceId),
    ...threadMethods(trx, workspaceId),
    ...entityMethods(trx, workspaceId),
    ...mergingMethods(trx, workspaceId),
    ...recordMethods(trx, workspaceId),
    ...erasingMethods(trx, workspaceId),
    ...runMethods(trx, workspaceId),
    ...inboxMethods(trx, workspaceId),
  };
}
