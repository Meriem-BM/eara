import type { Scope, ScopedStore, ScopedTx } from '@eara/core';
import type { Database } from '../../database/connect.ts';
import { runInScope, type Tx } from '../../database/scope.ts';
import { conversationMethods } from './conversations.ts';
import { graphMethods } from './graph.ts';
import { meetingMethods } from './meetings.ts';
import { peopleMethods } from './people.ts';
import { personalMethods } from './personal.ts';
import { searchMethods } from './search.ts';

/** Reads memory as one person (app_user). Row-level security hides what they may not see. */
export function createPgScopedStore(db: Database): ScopedStore {
  return {
    withScope: (scope, fn) => runInScope(db, scope, (trx) => fn(pgScopedTx(trx, scope))),
  };
}

export function pgScopedTx(trx: Tx, scope: Scope): ScopedTx {
  const { workspaceId, personId } = scope;
  return {
    scope,
    ...peopleMethods(trx, workspaceId, personId),
    ...conversationMethods(trx, workspaceId),
    ...searchMethods(trx, workspaceId),
    ...graphMethods(trx, workspaceId),
    ...meetingMethods(trx, workspaceId),
    ...personalMethods(trx, workspaceId, personId),
  };
}
