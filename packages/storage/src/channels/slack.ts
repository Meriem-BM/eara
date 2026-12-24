import { EaraError, type SlackDirectory, type SlackInstallStore } from '@eara/core';
import { sql } from 'kysely';
import { isRlsRefusal, isUniqueViolation } from '../common/errors/database.ts';
import { openToken, sealToken } from '../common/utils/token-box.ts';
import type { Database } from '../database/connect.ts';
import { runInScope } from '../database/scope.ts';

/** The company's Slack. Every member can read it, and only the owner can change it. */
export function createPgSlackInstalls(db: Database, key: Buffer): SlackInstallStore {
  return {
    get: (scope) =>
      runInScope(db, scope, async (trx) => {
        const row = await trx
          .selectFrom('slack_installs')
          .select(['team_id', 'team_name', 'bot_token_sealed'])
          .where('workspace_id', '=', scope.workspaceId)
          .executeTakeFirst();
        if (row === undefined) return null;
        const botToken = openToken(key, row.bot_token_sealed);
        return { teamId: row.team_id, teamName: row.team_name, botToken };
      }),

    save: async (scope, install) => {
      const columns = {
        team_id: install.teamId,
        team_name: install.teamName,
        bot_user_id: install.botUserId,
        bot_token_sealed: sealToken(key, install.botToken),
        installed_by: scope.personId,
      };
      try {
        await runInScope(db, scope, (trx) =>
          trx
            .insertInto('slack_installs')
            .values({ workspace_id: scope.workspaceId, ...columns })
            .onConflict((conflict) =>
              conflict.column('workspace_id').doUpdateSet({ ...columns, created_at: sql`now()` }),
            )
            .execute(),
        );
      } catch (error) {
        if (isRlsRefusal(error)) {
          throw new EaraError('forbidden', 'Only the owner can add Slack', { cause: error });
        }
        if (isUniqueViolation(error)) {
          throw new EaraError('conflict', 'This Slack is connected to another company', {
            cause: error,
          });
        }
        throw error;
      }
    },

    remove: (scope) =>
      runInScope(db, scope, async (trx) => {
        await trx
          .deleteFrom('slack_installs')
          .where('workspace_id', '=', scope.workspaceId)
          .execute();
      }),
  };
}

/** Which company a Slack belongs to. Its events only name the Slack. */
export function createPgSlackDirectory(db: Database, key: Buffer): SlackDirectory {
  return {
    find: async (teamId) => {
      const { rows } = await sql<{
        workspace_id: string;
        installed_by: string;
        bot_user_id: string;
        bot_token_sealed: string;
      }>`SELECT * FROM app_slack_install(${teamId})`.execute(db);
      const row = rows[0];
      if (row === undefined) return null;
      return {
        workspaceId: row.workspace_id,
        installerId: row.installed_by,
        botUserId: row.bot_user_id,
        botToken: openToken(key, row.bot_token_sealed),
      };
    },
  };
}
