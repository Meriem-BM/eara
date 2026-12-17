import type { Members, MyChannels, TeamStore } from '@eara/core';
import { sql } from 'kysely';
import type { Database } from '../connection/db.ts';
import { runInScope } from '../connection/scope.ts';

/** The workspace's members and the asker's own channels, over app_user: any member may read them. */
export function createPgTeamStore(db: Database): TeamStore {
  return {
    members: (scope) =>
      runInScope(db, scope, async (trx): Promise<Members> => {
        const rows = await trx
          .selectFrom('people as p')
          .select([
            'p.id',
            'p.display_name',
            'p.role',
            'p.created_at',
            sql<boolean>`EXISTS (
              SELECT 1 FROM identities i WHERE i.person_id = p.id AND i.kind = 'telegram'
            )`.as('telegram'),
          ])
          .where('p.workspace_id', '=', scope.workspaceId)
          .where('p.user_id', 'is not', null)
          .where('p.merged_into', 'is', null)
          .orderBy('p.created_at')
          .orderBy('p.id')
          .execute();
        return rows.map((row) => ({
          personId: row.id,
          name: row.display_name,
          role: row.role === 'owner' || row.role === 'admin' ? row.role : 'member',
          telegram: row.telegram,
          you: row.id === scope.personId,
          joinedAt: row.created_at.toISOString(),
        }));
      }),
    myChannels: (scope) =>
      runInScope(db, scope, async (trx): Promise<MyChannels> => {
        const row = await trx
          .selectNoFrom([
            sql<boolean>`EXISTS (
              SELECT 1 FROM identities
              WHERE person_id = ${scope.personId} AND kind = 'telegram'
            )`.as('telegram'),
            sql<boolean>`EXISTS (
              SELECT 1 FROM connections
              WHERE owner_id = ${scope.personId} AND channel = 'email' AND status = 'active'
            )`.as('email_forwarding'),
          ])
          .executeTakeFirstOrThrow();
        return { telegram: row.telegram, emailForwarding: row.email_forwarding };
      }),
  };
}
