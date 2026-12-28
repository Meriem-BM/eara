import {
  type AgentLog,
  AgentOrigin,
  AgentOutcome,
  AgentRunStatus,
  Citation,
  type SavedRun,
  type Scope,
} from '@eara/core';
import { sql } from 'kysely';
import type { Database } from '../database/connect.ts';
import { runInScope, type Tx } from '../database/scope.ts';

/** What a run saved so it could continue. All of it goes together. */
const NO_CHECKPOINT = { state: null, state_version: null, expires_at: null };

/** What the agent was asked and what it did, seen only by whoever asked. */
export function createPgAgentLog(db: Database): AgentLog {
  return {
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

    findRun: (scope, requestKey) =>
      runInScope(db, scope, async (trx) => {
        const row = await trx
          .selectFrom('agent_runs')
          .select(['id', 'status', 'outcome', 'answer', 'citations'])
          .select(['state', 'state_version', 'expires_at'])
          .where('workspace_id', '=', scope.workspaceId)
          .where('person_id', '=', scope.personId)
          .where('request_key', '=', requestKey)
          .where(heardBySame(scope))
          .orderBy('created_at', 'desc')
          .limit(1)
          .executeTakeFirst();
        return row === undefined ? null : toSavedRun(row);
      }),

    findPaused: (scope, channelRef, since) =>
      runInScope(db, scope, async (trx) => {
        const row = await trx
          .selectFrom('agent_runs')
          .select(['id', 'status', 'outcome', 'answer', 'citations', 'question'])
          .select(['state', 'state_version', 'expires_at'])
          .where('workspace_id', '=', scope.workspaceId)
          .where('person_id', '=', scope.personId)
          .where('channel_ref', '=', channelRef)
          .where('status', 'in', ['waiting_for_input', 'waiting_for_approval'])
          .where('created_at', '>=', since)
          // Once they asked something else here, the paused run is left to expire.
          .where(({ not, exists, selectFrom }) =>
            not(
              exists(
                selectFrom('agent_runs as later')
                  .select('later.id')
                  .whereRef('later.workspace_id', '=', 'agent_runs.workspace_id')
                  .whereRef('later.person_id', '=', 'agent_runs.person_id')
                  .whereRef('later.channel_ref', '=', 'agent_runs.channel_ref')
                  // One started at the same moment counts as later.
                  .whereRef('later.created_at', '>=', 'agent_runs.created_at')
                  .whereRef('later.id', '<>', 'agent_runs.id'),
              ),
            ),
          )
          .where(heardBySame(scope))
          .orderBy('created_at', 'desc')
          .limit(1)
          .executeTakeFirst();
        return row === undefined ? null : { ...toSavedRun(row), question: row.question };
      }),

    recentTurns: (scope, query) =>
      runInScope(db, scope, async (trx) => {
        const { listenerIds } = scope;
        const rows = await trx
          .selectFrom('agent_runs')
          .select(['question', 'answer', 'origin', 'channel_ref', 'created_at'])
          .where('outcome', 'in', ['answered', 'partial'])
          .where('created_at', '>=', query.since)
          .where('answer', 'is not', null)
          // In a group, only answers that everyone here already heard.
          .$if(listenerIds !== undefined, (query) =>
            query.where('listener_ids', '@>', sql<string[]>`${listenerIds}::uuid[]`),
          )
          .orderBy('created_at', 'desc')
          .limit(query.limit)
          .execute();
        return rows.flatMap((row) =>
          row.answer === null
            ? []
            : [
                {
                  question: row.question,
                  answer: row.answer,
                  origin: AgentOrigin.parse(row.origin),
                  channelRef: row.channel_ref,
                  at: row.created_at,
                },
              ],
        );
      }),

    allTurns: (scope) =>
      runInScope(db, scope, async (trx) => {
        const rows = await trx
          .selectFrom('agent_runs')
          .select(['question', 'answer', 'created_at'])
          // A run that forgot something has no words left.
          .where('question', '<>', '')
          .orderBy('created_at')
          .orderBy('id')
          .execute();
        return rows.map((row) => ({
          question: row.question,
          answer: row.answer,
          at: row.created_at,
        }));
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

/** Only a run heard by the same people. What a group asked never continues in private. */
const heardBySame = ({ listenerIds }: Scope) =>
  listenerIds === undefined
    ? sql<boolean>`listener_ids IS NULL`
    : sql<boolean>`listener_ids = ${listenerIds}::uuid[]`;

async function hasExpired(trx: Tx, runId: string): Promise<boolean> {
  const run = await trx
    .selectFrom('agent_runs')
    .select('status')
    .where('id', '=', runId)
    .executeTakeFirst();
  return run?.status === 'expired';
}

function toSavedRun(row: {
  id: string;
  status: string;
  outcome: string | null;
  answer: string | null;
  citations: unknown;
  state: unknown;
  state_version: number | null;
  expires_at: Date | null;
}): SavedRun {
  const { state, state_version: version, expires_at: expiresAt } = row;
  return {
    id: row.id,
    status: AgentRunStatus.parse(row.status),
    outcome: row.outcome === null ? null : AgentOutcome.parse(row.outcome),
    answer: row.answer,
    citations: Citation.array().parse(row.citations),
    checkpoint:
      state === null || version === null || expiresAt === null
        ? null
        : { state, version, expiresAt },
  };
}
