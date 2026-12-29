import {
  type AgentLog,
  AgentOutcome,
  AgentRunStatus,
  Citation,
  type SavedRun,
  type Scope,
} from '@eara/core';
import { sql } from 'kysely';
import type { Database } from '../database/connect.ts';
import { runInScope } from '../database/scope.ts';

// Finds an earlier run that a request may continue.

export function savedRunMethods(db: Database): Pick<AgentLog, 'findRun' | 'findPaused'> {
  return {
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
  };
}

/** Only a run heard by the same people. What a group asked never continues in private. */
const heardBySame = ({ listenerIds }: Scope) =>
  listenerIds === undefined
    ? sql<boolean>`listener_ids IS NULL`
    : sql<boolean>`listener_ids = ${listenerIds}::uuid[]`;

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
