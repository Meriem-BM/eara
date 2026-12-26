import type { ToolAccess, ToolConnectionStore } from '@eara/core';
import { sql } from 'kysely';
import { openToken, sealToken } from '../common/utils/token-box.ts';
import type { Database } from '../database/connect.ts';
import { runInScope, type Tx } from '../database/scope.ts';

/** A person's own connection to one tool, like GitHub. Nobody else can see it. */
export function createPgToolConnections(
  db: Database,
  key: Buffer,
  tool: 'github',
): ToolConnectionStore {
  const sealed = ({ accessToken, refreshToken, expiresAt }: ToolAccess) => ({
    access_token_sealed: sealToken(key, accessToken),
    refresh_token_sealed: sealToken(key, refreshToken),
    expires_at: expiresAt,
  });

  const stored = (trx: Tx, personId: string) =>
    trx
      .selectFrom('tool_connections')
      .selectAll()
      .where('person_id', '=', personId)
      .where('tool', '=', tool);

  const opened = (row: {
    access_token_sealed: string;
    refresh_token_sealed: string;
    expires_at: Date;
  }): ToolAccess => ({
    accessToken: openToken(key, row.access_token_sealed),
    refreshToken: openToken(key, row.refresh_token_sealed),
    expiresAt: row.expires_at,
  });

  return {
    get: (scope) =>
      runInScope(db, scope, async (trx) => {
        const row = await stored(trx, scope.personId).executeTakeFirst();
        if (row === undefined) return null;
        const status = row.status === 'revoked' ? 'revoked' : 'active';
        return { ...opened(row), account: row.account, status };
      }),

    save: (scope, { account, ...access }) =>
      runInScope(db, scope, async (trx) => {
        const values = { account, ...sealed(access) };
        await trx
          .insertInto('tool_connections')
          .values({ workspace_id: scope.workspaceId, person_id: scope.personId, tool, ...values })
          .onConflict((conflict) =>
            conflict
              .columns(['workspace_id', 'person_id', 'tool'])
              .doUpdateSet({ ...values, status: 'active', created_at: sql`now()` }),
          )
          .execute();
      }),

    // The row stays locked while the tool is asked: a refresh token used twice ends the connection.
    renew: (scope, change) =>
      runInScope(db, scope, async (trx) => {
        const row = await stored(trx, scope.personId)
          .where('status', '=', 'active')
          .forUpdate()
          .executeTakeFirst();
        if (row === undefined) return null;
        const current = opened(row);
        const next = await change(current);
        if (next === current) return current;
        await trx
          .updateTable('tool_connections')
          .set(next === null ? { status: 'revoked' } : sealed(next))
          .where('id', '=', row.id)
          .execute();
        return next;
      }),

    remove: (scope) =>
      runInScope(db, scope, async (trx) => {
        await trx
          .deleteFrom('tool_connections')
          .where('person_id', '=', scope.personId)
          .where('tool', '=', tool)
          .execute();
      }),
  };
}
