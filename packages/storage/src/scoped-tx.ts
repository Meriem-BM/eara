import type { Scope, ScopedTx } from '@eara/core';
import { PERSON_COLUMNS, THREAD_COLUMNS, toPerson, toThread } from './mappers.ts';
import type { ScopedTransaction } from './scope.ts';

/** ScopedTx over an app_user transaction: RLS filters every query to what the asker may see. */
export function pgScopedTx(trx: ScopedTransaction, scope: Scope): ScopedTx {
  return {
    scope,
    findPerson: async (personId) => {
      const row = await trx
        .selectFrom('people')
        .select(PERSON_COLUMNS)
        .where('workspace_id', '=', scope.workspaceId)
        .where('id', '=', personId)
        .executeTakeFirst();
      return row === undefined ? null : toPerson(row);
    },
    findVisibleThread: async (threadId) => {
      const row = await trx
        .selectFrom('threads')
        .select(THREAD_COLUMNS)
        .where('workspace_id', '=', scope.workspaceId)
        .where('id', '=', threadId)
        .executeTakeFirst();
      return row === undefined ? null : toThread(row);
    },
  };
}
