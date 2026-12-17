import { randomBytes } from 'node:crypto';
import type { Invite, InviteStore } from '@eara/core';
import { sql } from 'kysely';
import { refusalsAsErrors } from '../common/errors.ts';
import type { Database } from '../connection/db.ts';
import { runInScope } from '../connection/scope.ts';

type Row = { code: string; expires_at: Date };

const inviteOf = (row: Row): Invite => ({ code: row.code, expiresAt: row.expires_at });

/** The invite link's code: 128 random bits, base64url without padding (22 characters). */
const newCode = (): string => randomBytes(16).toString('base64url');

/** The workspace's invite over app_user. The code is readable only through the owner-only functions. */
export function createPgInviteStore(db: Database): InviteStore {
  return {
    current: (scope, now) =>
      refusalsAsErrors(() =>
        runInScope(db, scope, async (trx) => {
          const { rows } = await sql<Row>`SELECT code, expires_at FROM app_invite(${now})`.execute(
            trx,
          );
          return rows[0] === undefined ? null : inviteOf(rows[0]);
        }),
      ),
    reset: (scope, now) =>
      refusalsAsErrors(() =>
        runInScope(db, scope, async (trx) => {
          const { rows } = await sql<Row>`
            SELECT code, expires_at FROM app_reset_invite(${newCode()}, ${now})
          `.execute(trx);
          if (rows[0] === undefined) throw new Error('app_reset_invite returned no row');
          return inviteOf(rows[0]);
        }),
      ),
  };
}
