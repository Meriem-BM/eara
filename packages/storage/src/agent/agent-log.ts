import { type AgentLog, AgentOrigin } from '@eara/core';
import { sql } from 'kysely';
import type { Database } from '../connection/db.ts';
import { runInScope } from '../connection/scope.ts';

/** AgentLog over the app_user connection: RLS keeps every run its asker's alone. */
export function createAgentLog(db: Database): AgentLog {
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
          })
          .execute();
      }),

    finishRun: (scope, runId, end) =>
      runInScope(db, scope, async (trx) => {
        await trx
          .updateTable('agent_runs')
          .set({
            status: end.status,
            answer: end.answer,
            citations: JSON.stringify(end.citations),
            steps: end.steps,
            input_tokens: end.inputTokens,
            output_tokens: end.outputTokens,
            cost_usd: end.costUsd === null ? null : String(end.costUsd),
            latency_ms: Math.round(end.latencyMs),
            finished_at: end.finishedAt,
          })
          .where('id', '=', runId)
          .execute();
      }),

    addSteps: (scope, runId, steps) =>
      steps.length === 0
        ? Promise.resolve()
        : runInScope(db, scope, async (trx) => {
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

    runForReply: (scope, replyRef) =>
      runInScope(db, scope, async (trx) => {
        const row = await trx
          .selectFrom('agent_runs')
          .select('id')
          .where('workspace_id', '=', scope.workspaceId)
          .where('reply_ref', '=', replyRef)
          .executeTakeFirst();
        return row?.id ?? null;
      }),

    recentTurns: (scope, query) =>
      runInScope(db, scope, async (trx) => {
        const { listenerIds } = scope;
        const rows = await trx
          .selectFrom('agent_runs')
          .select(['question', 'answer', 'origin', 'channel_ref', 'created_at'])
          .where('status', '=', 'answered')
          .where('created_at', '>=', query.since)
          .where('answer', 'is not', null)
          // Null, for an answer only the asker read, contains nobody.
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
  };
}
