import type { SystemTx } from '@eara/core/system-store';
import { sql } from 'kysely';
import type { Tx } from '../../connection/scope.ts';
import { deletionMethods } from './deletion.ts';
import { entityMethods } from './entities.ts';
import { inboxMethods } from './inbox.ts';
import { peopleMethods } from './people.ts';
import { recordMethods } from './records.ts';
import { threadMethods } from './threads.ts';

/**
 * SystemTx over a memory_worker transaction. Every query also filters on
 * workspace_id explicitly: RLS already enforces it, but the explicit filter lets
 * Postgres use the workspace indexes.
 */
export function pgSystemTx(trx: Tx, workspaceId: string): SystemTx {
  return {
    workspaceId,
    lockWorkspaceForWrite: async () => {
      // Transaction-scoped: released automatically at COMMIT or ROLLBACK.
      await sql`SELECT pg_advisory_xact_lock(hashtextextended(${workspaceId}, 0))`.execute(trx);
    },
    ...peopleMethods(trx, workspaceId),
    ...threadMethods(trx, workspaceId),
    ...entityMethods(trx, workspaceId),
    ...recordMethods(trx, workspaceId),
    ...deletionMethods(trx, workspaceId),
    ...inboxMethods(trx, workspaceId),
  };
}
