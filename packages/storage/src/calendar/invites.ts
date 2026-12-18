import type {
  MeetingInviteDirectory,
  MeetingInviteStore,
  SavedInvitation,
  Scope,
} from '@eara/core';
import { sql, type Transaction } from 'kysely';
import type { Database } from '../connection/db.ts';
import { runInScope } from '../connection/scope.ts';
import type { DB } from '../generated/db.ts';

/** Invitations to the assistant over app_user, in the sender's scope. */
export function createPgMeetingInvites(db: Database): MeetingInviteStore {
  return {
    get: (scope, uid) =>
      runInScope(db, scope, async (trx) => {
        const row = await trx
          .selectFrom('meeting_invites')
          .select(['id', 'ics'])
          .where('workspace_id', '=', scope.workspaceId)
          .where('uid', '=', uid)
          .executeTakeFirst();
        return row ?? null;
      }),
    update: (scope, uid, change) =>
      runInScope(db, scope, async (trx) => {
        // One update of a UID at a time, even before its row exists.
        await sql`SELECT pg_advisory_xact_lock(hashtextextended(${`${scope.workspaceId}:${uid}`}, 0))`.execute(
          trx,
        );
        const stored = await trx
          .selectFrom('meeting_invites')
          .select('ics')
          .where('workspace_id', '=', scope.workspaceId)
          .where('uid', '=', uid)
          .executeTakeFirst();
        const next = await change(stored?.ics ?? null);
        if (next === null) return 'unchanged';
        await upsert(trx, scope, next);
        return 'saved';
      }),
    save: (scope, invitation) =>
      runInScope(db, scope, async (trx) => {
        return upsert(trx, scope, invitation);
      }),
  };
}

/** Inserts the invitation, or updates it keeping its first inviter (the meeting's memory is theirs). */
async function upsert(
  trx: Transaction<DB>,
  scope: Scope,
  invitation: SavedInvitation,
): Promise<{ id: string }> {
  const row = await trx
    .insertInto('meeting_invites')
    .values({
      workspace_id: scope.workspaceId,
      inviter_id: scope.personId,
      uid: invitation.uid,
      ics: invitation.ics,
      active: invitation.active,
    })
    .onConflict((conflict) =>
      conflict.columns(['workspace_id', 'uid']).doUpdateSet({
        ics: invitation.ics,
        active: invitation.active,
        updated_at: sql`now()`,
      }),
    )
    .returning('id')
    .executeTakeFirstOrThrow();
  return { id: row.id };
}

/** The invitations the worker books bots for, across workspaces (see migration 0009). */
export function createPgMeetingInviteDirectory(db: Database): MeetingInviteDirectory {
  return {
    invitersOf: async (uid) => {
      const { rows } = await sql<{ workspace_id: string; inviter_id: string }>`
        SELECT workspace_id, inviter_id FROM app_meeting_inviters(${uid})
      `.execute(db);
      return rows.map((row) => ({ workspaceId: row.workspace_id, personId: row.inviter_id }));
    },
    invitesToBook: async (now) => {
      const { rows } = await sql<{
        workspace_id: string;
        invite_id: string;
        inviter_id: string;
        ics: string;
      }>`SELECT workspace_id, invite_id, inviter_id, ics FROM app_meeting_invites_to_book(${now})`.execute(
        db,
      );
      return rows.map((row) => ({
        workspaceId: row.workspace_id,
        inviteId: row.invite_id,
        inviterId: row.inviter_id,
        ics: row.ics,
      }));
    },
  };
}
