import { type AgentOperation, type AgentOperations, OperationStatus } from '@eara/core';
import type { Database } from '../database/connect.ts';
import { runInScope, type Tx } from '../database/scope.ts';

/**
 * What the agent wants to change, seen only by whoever asked. Each step is one update that checks
 * the status first, so two callers can't both take it.
 */
export function createPgAgentOperations(db: Database): AgentOperations {
  return {
    propose: (scope, proposal) =>
      runInScope(db, scope, async (trx) => {
        await trx
          .insertInto('agent_operations')
          .values({
            id: proposal.id,
            run_id: proposal.runId,
            workspace_id: scope.workspaceId,
            person_id: scope.personId,
            tool: proposal.tool,
            input: JSON.stringify(proposal.input),
            description: proposal.description,
            status: 'proposed',
            created_at: proposal.createdAt,
            expires_at: proposal.expiresAt,
          })
          .execute();
      }),

    get: (scope, id) =>
      runInScope(db, scope, async (trx) =>
        toOperation(
          await selectOperation(trx).where('agent_operations.id', '=', id).executeTakeFirst(),
        ),
      ),

    latestIn: (scope, channelRef, since) =>
      runInScope(db, scope, async (trx) =>
        toOperation(
          await selectOperation(trx)
            .innerJoin('agent_runs', 'agent_runs.id', 'agent_operations.run_id')
            .where('agent_runs.channel_ref', '=', channelRef)
            .where('agent_operations.person_id', '=', scope.personId)
            .where('agent_operations.created_at', '>=', since)
            .orderBy('agent_operations.created_at', 'desc')
            .orderBy('agent_operations.id', 'desc')
            .limit(1)
            .executeTakeFirst(),
        ),
      ),

    latestOf: (scope, runId) =>
      runInScope(db, scope, async (trx) =>
        toOperation(
          await selectOperation(trx)
            .where('agent_operations.run_id', '=', runId)
            .orderBy('created_at', 'desc')
            .orderBy('id', 'desc')
            .limit(1)
            .executeTakeFirst(),
        ),
      ),

    triedBefore: (scope, { runId, tool, input }) =>
      runInScope(db, scope, async (trx) =>
        toOperation(
          await selectOperation(trx)
            .where('agent_operations.run_id', '=', runId)
            .where('agent_operations.tool', '=', tool)
            .where('agent_operations.status', 'in', ['executing', 'applied'])
            .where('agent_operations.input', '=', JSON.stringify(input))
            .orderBy('agent_operations.created_at', 'desc')
            .limit(1)
            .executeTakeFirst(),
        ),
      ),

    decide: (scope, id, decision, now) =>
      runInScope(db, scope, async (trx) => {
        const moved = await trx
          .updateTable('agent_operations')
          .set({ status: decision, decided_at: now })
          .where('id', '=', id)
          .where('status', '=', 'proposed')
          .where('expires_at', '>', now)
          .executeTakeFirst();
        return moved.numUpdatedRows === 1n;
      }),

    begin: (scope, id, now) =>
      runInScope(db, scope, async (trx) => {
        const moved = await trx
          .updateTable('agent_operations')
          .set({ status: 'executing', started_at: now })
          .where('id', '=', id)
          .where('status', '=', 'approved')
          .executeTakeFirst();
        return moved.numUpdatedRows === 1n;
      }),

    settle: (scope, id, result, now) =>
      runInScope(db, scope, async (trx) => {
        await trx
          .updateTable('agent_operations')
          .set({
            status: result.status,
            receipt: result.receipt === null ? null : JSON.stringify(result.receipt),
            settled_at: now,
          })
          .where('id', '=', id)
          .where('status', '=', 'executing')
          .execute();
      }),
  };
}

const selectOperation = (trx: Tx) =>
  trx
    .selectFrom('agent_operations')
    .select([
      'agent_operations.id',
      'agent_operations.run_id',
      'agent_operations.tool',
      'agent_operations.input',
      'agent_operations.description',
      'agent_operations.status',
      'agent_operations.receipt',
      'agent_operations.decided_at',
      'agent_operations.expires_at',
    ]);

type OperationRow = Awaited<ReturnType<ReturnType<typeof selectOperation>['executeTakeFirst']>>;

function toOperation(row: OperationRow): AgentOperation | null {
  if (row === undefined) return null;
  return {
    id: row.id,
    runId: row.run_id,
    tool: row.tool,
    input: row.input,
    description: row.description,
    status: OperationStatus.parse(row.status),
    receipt: row.receipt,
    decidedAt: row.decided_at,
    expiresAt: row.expires_at,
  };
}
