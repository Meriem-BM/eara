import { type AgentLog, AgentOrigin } from '@eara/core';
import { sql } from 'kysely';
import type { Database } from '../database/connect.ts';
import { runInScope } from '../database/scope.ts';

// What someone asked before, and what they were told.

export function turnMethods(
  db: Database,
): Pick<AgentLog, 'recentTurns' | 'isLatest' | 'lastAnswerUsing' | 'allTurns'> {
  return {
    recentTurns: (scope, query) =>
      runInScope(db, scope, async (trx) => {
        const { listenerIds } = scope;
        const rows = await trx
          .selectFrom('agent_runs')
          .select(['question', 'answer', 'origin', 'channel_ref', 'created_at'])
          // After a no, "at 4 then" still means that request.
          .where('outcome', 'in', ['answered', 'partial', 'declined'])
          .where('created_at', '>=', query.since)
          // A run that forgot something has no words left.
          .where('question', '<>', '')
          .$if(query.withAnswer === true, (query) => query.where('answer', 'is not', null))
          // In a group, only answers that everyone here already heard.
          .$if(listenerIds !== undefined, (query) =>
            query.where('listener_ids', '@>', sql<string[]>`${listenerIds}::uuid[]`),
          )
          .orderBy('created_at', 'desc')
          .limit(query.limit)
          .execute();
        return rows.map((row) => ({
          question: row.question,
          answer: row.answer,
          origin: AgentOrigin.parse(row.origin),
          channelRef: row.channel_ref,
          at: row.created_at,
        }));
      }),

    isLatest: (scope, runId) =>
      runInScope(db, scope, async (trx) => {
        const later = await trx
          .selectFrom('agent_runs as run')
          .innerJoin('agent_runs as later', (join) =>
            join
              .onRef('later.workspace_id', '=', 'run.workspace_id')
              .onRef('later.person_id', '=', 'run.person_id')
              .onRef('later.channel_ref', '=', 'run.channel_ref')
              // One started at the same moment counts as later.
              .onRef('later.created_at', '>=', 'run.created_at')
              .onRef('later.id', '<>', 'run.id'),
          )
          .select('later.id')
          .where('run.id', '=', runId)
          .limit(1)
          .executeTakeFirst();
        return later === undefined;
      }),

    lastAnswerUsing: (scope, { tool, itemId, since }) =>
      runInScope(db, scope, async (trx) => {
        const row = await trx
          .selectFrom('agent_runs as r')
          .select('r.answer')
          .where('r.outcome', '=', 'answered')
          .where('r.created_at', '>=', since)
          .where('r.answer', 'is not', null)
          .where('r.listener_ids', 'is', null)
          .where((eb) =>
            eb.exists(
              eb
                .selectFrom('agent_steps as s')
                .select('s.position')
                .whereRef('s.run_id', '=', 'r.id')
                .where('s.tool', '=', tool)
                .where('s.receipt_ids', '@>', sql<string[]>`${[itemId]}::uuid[]`),
            ),
          )
          .orderBy('r.created_at', 'desc')
          .limit(1)
          .executeTakeFirst();
        return row?.answer ?? null;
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
  };
}
