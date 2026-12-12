import type { Scope, ScopedTx } from '@eara/core';
import { PERSON_COLUMNS, THREAD_COLUMNS, toPerson, toThread } from '../../common/rows.ts';
import type { Tx } from '../../connection/scope.ts';
import { episodeMethods } from './episodes.ts';
import { meetingMethods } from './meeting-context.ts';
import { participantMethods } from './participants.ts';
import { recordGraphMethods } from './record-graph.ts';
import { recordSearchMethods } from './record-search.ts';

/** ScopedTx over an app_user transaction: RLS filters every query to what the asker may see. */
export function pgScopedTx(trx: Tx, scope: Scope): ScopedTx {
  const { workspaceId } = scope;
  const people = () =>
    trx.selectFrom('people').select(PERSON_COLUMNS).where('workspace_id', '=', workspaceId);
  const threads = () =>
    trx.selectFrom('threads').select(THREAD_COLUMNS).where('workspace_id', '=', workspaceId);

  return {
    scope,
    ...recordSearchMethods(trx, workspaceId),
    ...recordGraphMethods(trx, workspaceId),
    ...episodeMethods(trx, workspaceId),
    ...meetingMethods(trx, workspaceId),
    ...participantMethods(trx, workspaceId),

    findPerson: async (personId) => {
      const row = await people().where('id', '=', personId).executeTakeFirst();
      return row === undefined ? null : toPerson(row);
    },

    listPeople: async (personIds) => {
      if (personIds.length === 0) return [];
      const rows = await people()
        .where('id', 'in', [...personIds])
        .execute();
      return rows.map(toPerson);
    },

    findVisibleThread: async (threadId) => {
      const row = await threads().where('id', '=', threadId).executeTakeFirst();
      return row === undefined ? null : toThread(row);
    },

    listVisibleThreads: async (threadIds) => {
      if (threadIds.length === 0) return [];
      const rows = await threads()
        .where('id', 'in', [...threadIds])
        .execute();
      return rows.map(toThread);
    },

    // answers_log only accepts rows for the scope's own workspace and person.
    insertAnswer: async (log) => {
      await trx
        .insertInto('answers')
        .values({
          id: log.id,
          workspace_id: workspaceId,
          asker_id: scope.personId,
          surface: log.surface,
          question: log.question,
          answer: log.answer,
          abstained: log.abstained,
          record_ids: [...log.recordIds],
          episode_ids: [...log.episodeIds],
          model: log.model,
          latency_ms: Math.round(log.latencyMs),
          created_at: log.createdAt,
        })
        .execute();
    },
  };
}
