import type { SystemTx } from '@eara/core/system-store';
import type { Tx } from '../../database/scope.ts';
import { idsOf } from '../reading/people.ts';

// Says that two people, or two topics, are the same. The duplicate keeps its own row and only
// points to the real one, so nothing that was saved changes and undoing it is one update.
// Duplicates always point straight to the real one, never to another duplicate.

type MergingMethods = Pick<
  SystemTx,
  'listIdsOf' | 'mergePeople' | 'splitPeople' | 'mergeEntities' | 'splitEntities'
>;

export function mergingMethods(trx: Tx, workspaceId: string): MergingMethods {
  const split = async (table: 'people' | 'entities', duplicateId: string) => {
    const result = await trx
      .updateTable(table)
      .set({ merged_into: null })
      .where('workspace_id', '=', workspaceId)
      .where('id', '=', duplicateId)
      .where('merged_into', 'is not', null)
      .executeTakeFirst();
    return result.numUpdatedRows > 0n;
  };

  const link = async (table: 'people' | 'entities', duplicateId: string, realId: string) => {
    await trx
      .updateTable(table)
      .set({ merged_into: realId })
      .where('workspace_id', '=', workspaceId)
      .where((eb) => eb.or([eb('id', '=', duplicateId), eb('merged_into', '=', duplicateId)]))
      .execute();
  };

  return {
    listIdsOf: (personId) => idsOf(trx, workspaceId, personId),

    mergePeople: async (duplicateId, realId) => {
      // Locked, because joining or being removed doesn't wait for the workspace lock.
      const people = await trx
        .selectFrom('people')
        .select(['id', 'user_id'])
        .where('workspace_id', '=', workspaceId)
        .where('id', 'in', [duplicateId, realId])
        .where('merged_into', 'is', null)
        .where('removed_at', 'is', null)
        .orderBy('id')
        .forUpdate()
        .execute();
      const duplicate = people.find((person) => person.id === duplicateId);
      if (people.length < 2 || duplicate?.user_id !== null) return false;
      await link('people', duplicateId, realId);
      return true;
    },

    splitPeople: (duplicateId) => split('people', duplicateId),

    // Either one may already be a duplicate of a topic the owner hasn't heard of.
    mergeEntities: async (duplicateId, realId) => {
      const rows = await trx
        .selectFrom('entities')
        .select((eb) => ['id', eb.fn.coalesce('merged_into', 'id').as('real_id')])
        .where('workspace_id', '=', workspaceId)
        .where('id', 'in', [duplicateId, realId])
        .execute();
      const realOf = new Map(rows.map((row) => [row.id, row.real_id]));
      const [from, into] = [realOf.get(duplicateId), realOf.get(realId)];
      if (from === undefined || into === undefined || from === into) return false;
      await link('entities', from, into);
      return true;
    },

    splitEntities: (duplicateId) => split('entities', duplicateId),
  };
}
