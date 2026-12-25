import type {
  MeetingBotStore,
  MeetingInviteDirectory,
  MeetingInviteStore,
  SavedInvitation,
  Scope,
} from '@eara/core';
import { sql } from 'kysely';
import type { Database } from '../database/connect.ts';
import { runInScope, type Tx } from '../database/scope.ts';

// The meetings the assistant is invited to.

/** Their invitations, which any member can send or change. */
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
        // One change to a meeting at a time, even before we have saved it once.
        await sql`SELECT pg_advisory_xact_lock(hashtextextended(${`${scope.workspaceId}:${uid}`}, 0))`.execute(
          trx,
        );
        const stored = await trx
          .selectFrom('meeting_invites as i')
          .innerJoin('people as p', 'p.id', 'i.inviter_id')
          .select('i.ics')
          .where('i.workspace_id', '=', scope.workspaceId)
          .where('i.uid', '=', uid)
          .where('p.is_member', '=', true)
          .executeTakeFirst();
        const next = await change(stored?.ics ?? null);
        if (next === null) return 'unchanged';
        await upsert(trx, scope, next);
        return 'saved';
      }),

    save: (scope, invitation) => runInScope(db, scope, (trx) => upsert(trx, scope, invitation)),
  };
}

/** The same invitations, looked up in every workspace. */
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
        active: boolean;
      }>`SELECT workspace_id, invite_id, inviter_id, ics, active FROM app_meeting_invites_to_book(${now})`.execute(
        db,
      );
      return rows.map((row) => ({
        workspaceId: row.workspace_id,
        inviteId: row.invite_id,
        inviterId: row.inviter_id,
        ics: row.ics,
        active: row.active,
      }));
    },
  };
}

/** The bots that will join those meetings, one for each time a meeting takes place. */
export function createPgMeetingBots(db: Database): MeetingBotStore {
  return {
    list: (scope, inviteId) =>
      runInScope(db, scope, async (trx) => {
        const rows = await trx
          .selectFrom('meeting_bots')
          .select(['occurrence_start', 'meeting_url', 'bot_id'])
          .where('invite_id', '=', inviteId)
          .orderBy('occurrence_start')
          .execute();
        return rows.map((row) => ({
          occurrence: row.occurrence_start,
          link: row.meeting_url,
          botId: row.bot_id,
        }));
      }),

    claim: (scope, inviteId, occurrence, link) =>
      runInScope(db, scope, async (trx) => {
        const row = await trx
          .insertInto('meeting_bots')
          .values({
            workspace_id: scope.workspaceId,
            invite_id: inviteId,
            occurrence_start: occurrence,
            meeting_url: link,
          })
          .onConflict((conflict) => conflict.columns(['invite_id', 'occurrence_start']).doNothing())
          .returning('invite_id')
          .executeTakeFirst();
        return row === undefined ? 'taken' : 'claimed';
      }),

    setBot: (scope, inviteId, occurrence, botId) =>
      runInScope(db, scope, async (trx) => {
        await trx
          .updateTable('meeting_bots')
          .set({ bot_id: botId })
          .where('invite_id', '=', inviteId)
          .where('occurrence_start', '=', occurrence)
          .execute();
      }),

    remove: (scope, inviteId, occurrence) =>
      runInScope(db, scope, async (trx) => {
        await trx
          .deleteFrom('meeting_bots')
          .where('invite_id', '=', inviteId)
          .where('occurrence_start', '=', occurrence)
          .execute();
      }),
  };
}

/**
 * Saves an invitation. A changed one stays with whoever sent it first, because the meeting's
 * memory is theirs, unless they are no longer a member.
 */
async function upsert(trx: Tx, scope: Scope, invitation: SavedInvitation): Promise<{ id: string }> {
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
        inviter_id: sql<string>`CASE
          WHEN (SELECT p.is_member FROM people p WHERE p.id = meeting_invites.inviter_id)
          THEN meeting_invites.inviter_id ELSE excluded.inviter_id END`,
        ics: invitation.ics,
        active: invitation.active,
        updated_at: sql`now()`,
      }),
    )
    .returning('id')
    .executeTakeFirstOrThrow();
  return { id: row.id };
}
