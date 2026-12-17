import type { SystemTx } from '@eara/core/system-store';
import { sql } from 'kysely';
import { PERSON_COLUMNS, toPerson } from '../../common/rows.ts';
import type { Tx } from '../../connection/scope.ts';

type PeopleMethods = Pick<
  SystemTx,
  | 'addIdentity'
  | 'findHandles'
  | 'findPeopleByIdentity'
  | 'findPeopleByDisplayName'
  | 'createContact'
  | 'findOrCreateAudienceSet'
  | 'listAudienceMembers'
  | 'listThreadViewersAt'
  | 'listMemberIds'
>;

export function peopleMethods(trx: Tx, workspaceId: string): PeopleMethods {
  return {
    addIdentity: async (identity) => {
      await trx
        .insertInto('identities')
        .values({
          workspace_id: workspaceId,
          person_id: identity.personId,
          kind: identity.kind,
          value: identity.value,
          confidence: identity.confidence,
        })
        // A contact's handle becomes the member's once they link it; another member's stays theirs.
        .onConflict((conflict) =>
          conflict
            .columns(['workspace_id', 'kind', 'value'])
            .doUpdateSet((eb) => ({
              person_id: eb.ref('excluded.person_id'),
              confidence: eb.ref('excluded.confidence'),
            }))
            .where((eb) =>
              eb(
                'identities.person_id',
                'in',
                eb.selectFrom('people').select('id').where('user_id', 'is', null),
              ),
            ),
        )
        .execute();
    },

    findHandles: async (personId, kind) => {
      const rows = await trx
        .selectFrom('identities')
        .select('value')
        .where('workspace_id', '=', workspaceId)
        .where('person_id', '=', personId)
        .where('kind', '=', kind)
        .execute();
      return rows.map((row) => row.value);
    },
    findPeopleByIdentity: async (kind, values) => {
      if (values.length === 0) return [];
      const rows = await trx
        .selectFrom('identities as i')
        .innerJoin('people as p', 'p.id', 'i.person_id')
        .select(PERSON_COLUMNS.map((column) => `p.${column}` as const))
        .select('i.value as matched_value')
        .where('i.workspace_id', '=', workspaceId)
        .where('i.kind', '=', kind)
        .where('i.value', 'in', values)
        .execute();
      return rows.map(({ matched_value, ...person }) => ({
        value: matched_value,
        person: toPerson(person),
      }));
    },

    findPeopleByDisplayName: async (names) => {
      if (names.length === 0) return [];
      const wanted = new Map(names.map((name) => [name.toLowerCase(), name]));
      const rows = await trx
        .selectFrom('people')
        .select(PERSON_COLUMNS)
        .where('workspace_id', '=', workspaceId)
        .where(sql<string>`lower(display_name)`, 'in', [...wanted.keys()])
        .execute();
      return rows.flatMap((row) => {
        const value = wanted.get(row.display_name.toLowerCase());
        return value === undefined ? [] : [{ value, person: toPerson(row) }];
      });
    },

    createContact: async (contact) => {
      const row = await trx
        .insertInto('people')
        .values({
          id: contact.id,
          workspace_id: workspaceId,
          display_name: contact.displayName,
          created_at: contact.createdAt,
        })
        .returning(PERSON_COLUMNS)
        .executeTakeFirstOrThrow();
      if (contact.identities.length > 0) {
        await trx
          .insertInto('identities')
          .values(
            contact.identities.map((identity) => ({
              workspace_id: workspaceId,
              person_id: contact.id,
              kind: identity.kind,
              value: identity.value,
              confidence: identity.confidence,
              created_at: contact.createdAt,
            })),
          )
          .execute();
      }
      return toPerson(row);
    },

    findOrCreateAudienceSet: async (newId, memberIds, memberHash) => {
      // ON CONFLICT DO NOTHING + re-select: safe even if another writer created it first.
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
        .selectFrom('audience_set_members')
        .select('person_id')
        .where('workspace_id', '=', workspaceId)
        .where('set_id', '=', audienceSetId)
        .orderBy('person_id')
        .execute();
      return rows.map((row) => row.person_id);
    },
    listThreadViewersAt: async (threadId, at) => {
      const rows = await trx
        .selectFrom('episodes as e')
        .innerJoin('audience_set_members as m', 'm.set_id', 'e.audience_set_id')
        .select('m.person_id')
        .distinct()
        .where('e.workspace_id', '=', workspaceId)
        .where('m.workspace_id', '=', workspaceId)
        .where('e.thread_id', '=', threadId)
        .where('e.ingested_at', '<=', at)
        .orderBy('m.person_id')
        .execute();
      return rows.map((row) => row.person_id);
    },
    listMemberIds: async () => {
      const rows = await trx
        .selectFrom('people')
        .select('id')
        .where('workspace_id', '=', workspaceId)
        .where('user_id', 'is not', null)
        .where('merged_into', 'is', null)
        .orderBy('id')
        .execute();
      return rows.map((row) => row.id);
    },
  };
}
