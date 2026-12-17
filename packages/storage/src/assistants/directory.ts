import type { AssistantDirectory } from '@eara/core';
import { sql } from 'kysely';
import type { Database } from '../connection/db.ts';

/**
 * Assistant lookups for webhooks and the worker, over app_user. There is no scope
 * yet, so they go through definer functions that return ids and settings only.
 */
export function createPgAssistantDirectory(db: Database): AssistantDirectory {
  return {
    workspaceForAddress: async (address) => {
      const { rows } = await sql<{ id: string | null }>`
        SELECT app_workspace_for_assistant_email(${address}) AS id
      `.execute(db);
      return rows[0]?.id ?? null;
    },
    briefingCandidates: async () => {
      const { rows } = await sql<{
        workspace_id: string;
        founder_id: string;
        timezone: string;
        briefing_hour: number;
        last_briefing_on: string | null;
        telegram_chat_id: string | null;
      }>`
        SELECT workspace_id, founder_id, timezone, briefing_hour,
               last_briefing_on::text AS last_briefing_on, telegram_chat_id
        FROM app_briefing_candidates()
      `.execute(db);
      return rows.map((row) => ({
        workspaceId: row.workspace_id,
        founderId: row.founder_id,
        timezone: row.timezone,
        briefingHour: row.briefing_hour,
        lastBriefingOn: row.last_briefing_on,
        telegramChatId: row.telegram_chat_id,
      }));
    },
    markBriefed: async (workspaceId, localDate) => {
      await sql`SELECT app_mark_briefed(${workspaceId}::uuid, ${localDate}::date)`.execute(db);
    },
  };
}
