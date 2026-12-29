import type { AgentLog } from '@eara/core';
import type { Database } from '../database/connect.ts';
import { runInScope, type Tx } from '../database/scope.ts';
import { savedRunMethods } from './saved-runs.ts';
import { turnMethods } from './turns.ts';

/** What a run saved so it could continue. All of it goes together. */
const NO_CHECKPOINT = { state: null, state_version: null, expires_at: null };

/** What the agent was asked and what it did, seen only by whoever asked. */
export function createPgAgentLog(db: Database): AgentLog {
  return {
    ...savedRunMethods(db),
    ...turnMethods(db),

    startRun: (scope, run) =>
      runInScope(db, scope, async (trx) => {
        await trx
          .insertInto('agent_runs')
          .values({
            id: run.id,
            workspace_id: scope.workspaceId,
            person_id: scope.personId,
            surface: run.surface,
            origin: run.origin,
            channel_ref: run.channelRef,
            listener_ids: scope.listenerIds ?? null,
            status: 'running',
            question: run.question,
            model: run.model,
            created_at: run.createdAt,
            request_key: run.requestKey,
          })
          .execute();
      }),

    addSteps: (scope, runId, steps) =>
      steps.length === 0
        ? Promise.resolve()
        : runInScope(db, scope, async (trx) => {
            if (await hasExpired(trx, runId)) return;
            await trx
              .insertInto('agent_steps')
              .values(
                steps.map((step) => ({
                  run_id: runId,
                  workspace_id: scope.workspaceId,
                  person_id: scope.personId,
                  position: step.index,
                  kind: step.kind,
                  tool: step.tool,
                  input: step.input === null ? null : JSON.stringify(step.input),
                  receipt_ids: [...step.receiptIds],
                  error_code: step.errorCode,
                  input_tokens: step.inputTokens,
                  output_tokens: step.outputTokens,
                  latency_ms: Math.round(step.latencyMs),
                })),
              )
              // A run that continues logs its earlier steps again.
              .onConflict((conflict) => conflict.columns(['run_id', 'position']).doNothing())
              .execute();
          }),

    finishRun: (scope, runId, end) =>
      runInScope(db, scope, async (trx) => {
        await trx
          .updateTable('agent_runs')
          .set({
            status: end.status,
            outcome: end.outcome,
            answer: end.answer,
            citations: JSON.stringify(end.citations),
            steps: end.steps,
            input_tokens: end.inputTokens,
            output_tokens: end.outputTokens,
            cost_usd: end.costUsd === null ? null : String(end.costUsd),
            latency_ms: Math.round(end.latencyMs),
            finished_at: end.finishedAt,
            // We only kept what it read so it could continue.
            ...(end.status === 'completed' ? NO_CHECKPOINT : {}),
          })
          .where('id', '=', runId)
          // What an expired run read may be forgotten by now, so we don't save its answer.
          .where('status', '<>', 'expired')
          .execute();
      }),

    saveCheckpoint: (scope, runId, checkpoint) =>
      runInScope(db, scope, async (trx) => {
        const result = await trx
          .updateTable('agent_runs')
          .set({
            status: 'running',
            state: JSON.stringify(checkpoint.state),
            state_version: checkpoint.version,
            expires_at: checkpoint.expiresAt,
          })
          .where('id', '=', runId)
          // An expired run stays ended, because what it read may be forgotten by now.
          .where('status', 'not in', ['completed', 'expired'])
          .executeTakeFirst();
        return result.numUpdatedRows > 0n;
      }),

    continueWith: (scope, runId, requestKey) =>
      runInScope(db, scope, async (trx) => {
        await trx
          .updateTable('agent_runs')
          .set({ request_key: requestKey })
          .where('id', '=', runId)
          .execute();
      }),

    dropCheckpoint: (scope, runId) =>
      runInScope(db, scope, async (trx) => {
        await trx.updateTable('agent_runs').set(NO_CHECKPOINT).where('id', '=', runId).execute();
      }),

    settlePaused: (scope, runId, end) =>
      runInScope(db, scope, async (trx) => {
        await trx
          .updateTable('agent_runs')
          .set({
            status: 'completed',
            outcome: end.outcome,
            finished_at: end.finishedAt,
            ...NO_CHECKPOINT,
          })
          .where('id', '=', runId)
          .where('status', 'in', ['waiting_for_input', 'waiting_for_approval'])
          .execute();
      }),

    recordReply: (scope, runId, replyRef) =>
      runInScope(db, scope, async (trx) => {
        await trx
          .updateTable('agent_runs')
          .set({ reply_ref: replyRef })
          .where('id', '=', runId)
          .execute();
      }),

    rateReply: (scope, replyRef, helpful) =>
      runInScope(db, scope, async (trx) => {
        const row = await trx
          .updateTable('agent_runs')
          .set({ helpful })
          .where('workspace_id', '=', scope.workspaceId)
          .where('reply_ref', '=', replyRef)
          .returning('id')
          .executeTakeFirst();
        return row?.id ?? null;
      }),
  };
}

async function hasExpired(trx: Tx, runId: string): Promise<boolean> {
  const run = await trx
    .selectFrom('agent_runs')
    .select('status')
    .where('id', '=', runId)
    .executeTakeFirst();
  return run?.status === 'expired';
}
