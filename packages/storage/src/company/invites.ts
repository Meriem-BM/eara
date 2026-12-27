import { randomBytes } from 'node:crypto';
import type { Invite, InviteStore } from '@eara/core';
import { sql } from 'kysely';
import { refusalsAsErrors } from '../common/errors/database.ts';
import type { Database } from '../database/connect.ts';
import { runInScope } from '../database/scope.ts';

/** The company's invite link. Only the owner can see it or make a new one. Its code opens it. */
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

    byCode: async (code, now) => {
      const { rows } = await sql<{
        workspace_id: string;
        owner_id: string;
        expires_at: Date;
        emailed: number;
      }>`SELECT * FROM app_invite_by_code(${code}, ${now})`.execute(db);
      const [row] = rows;
      if (row === undefined) return null;
      return {
        scope: { workspaceId: row.workspace_id, personId: row.owner_id },
        invite: inviteOf({ code, expires_at: row.expires_at }),
        emailed: row.emailed,
      };
    },
  };
}

type Row = { code: string; expires_at: Date };

const inviteOf = (row: Row): Invite => ({ code: row.code, expiresAt: row.expires_at });

/** 128 random bits, so nobody can guess it. */
const newCode = (): string => randomBytes(16).toString('base64url');
