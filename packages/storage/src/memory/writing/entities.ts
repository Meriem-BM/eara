import type { EntityWriting } from '@eara/core/system-store';
import { sql } from 'kysely';
import { ENTITY_COLUMNS } from '../../common/constants/columns.ts';
import { toEntity } from '../../common/utils/rows.ts';
import { cosineSimilarity, halfvec } from '../../common/utils/search.ts';
import type { Tx } from '../../database/scope.ts';

// What memories are about: projects, clients, products and so on.

export function entityMethods(trx: Tx, workspaceId: string): EntityWriting {
  return {
    findEntitiesByName: async (names) => {
      if (names.length === 0) return [];
      const wanted = new Map(names.map((name) => [name.toLowerCase(), name]));
      const keys = [...wanted.keys()];
      const rows = await trx
        .selectFrom('entities')
        .select(ENTITY_COLUMNS)
        .select(sql<string>`lower(canonical_name)`.as('matched'))
        .where('workspace_id', '=', workspaceId)
        .where(sql<string>`lower(canonical_name)`, 'in', keys)
        .execute();
      return rows.flatMap(({ matched, ...entity }) => {
        const name = wanted.get(matched);
        return name === undefined ? [] : [{ name, entity: toEntity(entity) }];
      });
    },

    // A workspace has a few hundred of these, so reading them all is fine without an index.
    findMostSimilarEntity: async (embedding, minSimilarity) => {
      const row = await trx
        .selectFrom('entities')
        .select(ENTITY_COLUMNS)
        .select(cosineSimilarity('embedding', embedding).as('similarity'))
        .where('workspace_id', '=', workspaceId)
        .where('embedding', 'is not', null)
        .where(cosineSimilarity('embedding', embedding), '>=', minSimilarity)
        .orderBy('similarity', 'desc')
        .limit(1)
        .executeTakeFirst();
      if (row === undefined) return null;
      const { similarity, ...entity } = row;
      return toEntity(entity);
    },

    createEntity: async (entity) => {
      const row = await trx
        .insertInto('entities')
        .values({
          id: entity.id,
          workspace_id: workspaceId,
          kind: entity.kind,
          canonical_name: entity.canonicalName,
          embedding: halfvec(entity.embedding),
          created_at: entity.createdAt,
        })
        .returning(ENTITY_COLUMNS)
        .executeTakeFirstOrThrow();
      return toEntity(row);
    },
  };
}
