import { type AgentLog, AgentOrigin } from '@eara/core';
import { sql } from 'kysely';
import type { Database } from '../database/connect.ts';
import { runInScope } from '../database/scope.ts';

// What someone asked before, and what they were told.

export function turnMethods(db: Database): Pick<AgentLog, 'recentTurns' | 'allTurns'> {
  return {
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
  };
}
