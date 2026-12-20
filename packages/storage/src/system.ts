import type { SystemStore, SystemTx } from '@eara/core/system-store';
import type { Database } from './connection/db.ts';
import { runInSystemScope } from './connection/scope.ts';
import { pgSystemTx } from './system/tx/index.ts';

export { createAgentRunExpiry } from './system/agent-run-expiry.ts';
export { createPgInboundQueue } from './system/inbound-queue.ts';
export { createPgJobStore } from './system/job-store.ts';
export { createOperationReconcile } from './system/operation-reconcile.ts';

/**
 * SystemStore over the memory_worker connection. Its own entry point
 * (`@eara/storage/system`) so dependency-cruiser can limit who wires it up.
 */
export function createPgSystemStore(workerDb: Database): SystemStore {
  return {
    withSystemScope: <T>(workspaceId: string, fn: (tx: SystemTx) => Promise<T>) =>
      runInSystemScope(workerDb, workspaceId, (trx) => fn(pgSystemTx(trx, workspaceId))),
  };
}
