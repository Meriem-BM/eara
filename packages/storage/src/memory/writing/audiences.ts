import type { SystemTx } from '@eara/core/system-store';
import { realIdOf } from '../../common/utils/rows.ts';
import type { Tx } from '../../database/scope.ts';

// Who can see what. An audience is a fixed set of people, stored once per workspace.

type AudienceMethods = Pick<
  SystemTx,
  | 'findOrCreateAudienceSet'
  | 'listAudienceMembers'
  | 'listThreadViewersAt'
  | 'listAudiencesOnlySeenBy'
>;

export function audienceMethods(trx: Tx, workspaceId: string): AudienceMethods {
  return {
    findOrCreateAudienceSet: async (newId, memberIds, memberHash) => {
      // Someone else may have just created the same set. Then we use theirs.
      const inserted = await trx
        .insertInto('audience_sets')
        .values({
          id: newId,
          workspace_id: workspaceId,
          member_hash: memberHash,
          size: memberIds.length,
        })
        .onConflict((conflict) => conflict.columns(['workspace_id', 'member_hash']).doNothing())
        .returning('id')
        .executeTakeFirst();
      if (inserted !== undefined) {
        await trx
          .insertInto('audience_set_members')
          .values(
            memberIds.map((personId) => ({
              workspace_id: workspaceId,
              set_id: newId,
              person_id: personId,
            })),
          )
          .execute();
        return inserted.id;
      }
      const existing = await trx
        .selectFrom('audience_sets')
        .select('id')
        .where('workspace_id', '=', workspaceId)
        .where('member_hash', '=', memberHash)
        .executeTakeFirstOrThrow();
      return existing.id;
    },

    listAudienceMembers: async (audienceSetId) => {
      const rows = await trx
        .selectFrom('audience_set_members as m')
        .innerJoin('people as p', 'p.id', 'm.person_id')
        .select(realIdOf('p').as('person_id'))
        .distinct()
        .where('m.workspace_id', '=', workspaceId)
        .where('m.set_id', '=', audienceSetId)
        .orderBy('person_id')
        .execute();
      return rows.map((row) => row.person_id);
    },

    listThreadViewersAt: async (threadId, at) => {
      const rows = await trx
        .selectFrom('episodes as e')
        .innerJoin('audience_set_members as m', 'm.set_id', 'e.audience_set_id')
        .innerJoin('people as p', 'p.id', 'm.person_id')
        .select(realIdOf('p').as('person_id'))
        .distinct()
        .where('e.workspace_id', '=', workspaceId)
        .where('m.workspace_id', '=', workspaceId)
        .where('e.thread_id', '=', threadId)
        .where('e.ingested_at', '<=', at)
        .orderBy('person_id')
        .execute();
      return rows.map((row) => row.person_id);
    },

    listAudiencesOnlySeenBy: async (personId) => {
      const rows = await trx
        .selectFrom('audience_set_members as mine')
        .innerJoin('people as me', 'me.id', 'mine.person_id')
        .select('mine.set_id')
        .distinct()
        .where('mine.workspace_id', '=', workspaceId)
        .where(realIdOf('me'), '=', personId)
        .where(({ not, exists, selectFrom }) =>
          not(
            exists(
              selectFrom('audience_set_members as other')
                .innerJoin('people as named', 'named.id', 'other.person_id')
                .innerJoin('people as p', (join) => join.on('p.id', '=', realIdOf('named')))
                .select('p.id')
                .whereRef('other.set_id', '=', 'mine.set_id')
                .where('p.id', '<>', personId)
                .where((eb) =>
                  eb.or([eb('p.user_id', 'is not', null), eb('p.removed_at', 'is not', null)]),
                ),
            ),
          ),
        )
        .execute();
      return rows.map((row) => row.set_id);
    },
  };
}
