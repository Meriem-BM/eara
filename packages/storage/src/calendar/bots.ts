import type { MeetingBotStore } from '@eara/core';
import type { Database } from '../connection/db.ts';
import { runInScope } from '../connection/scope.ts';

/** The bots booked for invitations' occurrences, over app_user. */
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
