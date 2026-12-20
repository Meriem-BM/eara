import type { CalendarAccountStore } from '@eara/core';
import { sql } from 'kysely';
import { openToken, sealToken } from '../common/token-box.ts';
import type { Database } from '../connection/db.ts';
import { runInScope } from '../connection/scope.ts';

const PROVIDER = 'google';

/** A member's connected calendar, over app_user: RLS lets only that member see it. */
export function createPgCalendarAccounts(db: Database, key: Buffer): CalendarAccountStore {
  return {
    get: (scope) =>
      runInScope(db, scope, async (trx) => {
        const row = await trx
          .selectFrom('calendar_accounts')
          .select(['account_email', 'refresh_token_sealed', 'status', 'can_write'])
          .where('person_id', '=', scope.personId)
          .where('provider', '=', PROVIDER)
          .executeTakeFirst();
        if (row === undefined) return null;
        return {
          email: row.account_email,
          refreshToken: openToken(key, row.refresh_token_sealed),
          status: row.status === 'revoked' ? 'revoked' : 'active',
          canWrite: row.can_write,
        };
      }),
    save: (scope, account) =>
      runInScope(db, scope, async (trx) => {
        const sealed = sealToken(key, account.refreshToken);
        await trx
          .insertInto('calendar_accounts')
          .values({
            workspace_id: scope.workspaceId,
            person_id: scope.personId,
            provider: PROVIDER,
            account_email: account.email,
            refresh_token_sealed: sealed,
            can_write: account.canWrite,
          })
          .onConflict((conflict) =>
            conflict.columns(['workspace_id', 'person_id', 'provider']).doUpdateSet({
              account_email: account.email,
              refresh_token_sealed: sealed,
              can_write: account.canWrite,
              status: 'active',
              created_at: sql`now()`,
            }),
          )
          .execute();
      }),
    markRevoked: (scope) =>
      runInScope(db, scope, async (trx) => {
        await trx
          .updateTable('calendar_accounts')
          .set({ status: 'revoked' })
          .where('person_id', '=', scope.personId)
          .where('provider', '=', PROVIDER)
          .execute();
      }),
    remove: (scope) =>
      runInScope(db, scope, async (trx) => {
        await trx
          .deleteFrom('calendar_accounts')
          .where('person_id', '=', scope.personId)
          .where('provider', '=', PROVIDER)
          .execute();
      }),
  };
}
