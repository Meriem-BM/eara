import type { SystemTx } from '@eara/core/system-store';
import { sql } from 'kysely';
import { PERSON_COLUMNS } from '../../common/constants/columns.ts';
import { columnsOf, realIdOf, toPerson } from '../../common/utils/rows.ts';
import type { Tx } from '../../database/scope.ts';

// The people of a workspace: members, and contacts who can't sign in.

type PeopleMethods = Pick<
  SystemTx,
  | 'findPeopleByIdentity'
  | 'findPeopleByDisplayName'
  | 'findHandles'
  | 'createContact'
  | 'addIdentity'
  | 'listMemberIds'
  | 'wasRemovedBefore'
  | 'finishRemoval'
>;

export function peopleMethods(trx: Tx, workspaceId: string): PeopleMethods {
  return {
    findPeopleByIdentity: async (kind, values) => {
      if (values.length === 0) return [];
      const rows = await trx
        .selectFrom('identities as i')
        .innerJoin('people as named', 'named.id', 'i.person_id')
        .innerJoin('people as p', (join) => join.on('p.id', '=', realIdOf('named')))
        .select(columnsOf('p', PERSON_COLUMNS))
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
        .selectFrom('people as named')
        .innerJoin('people as p', (join) => join.on('p.id', '=', realIdOf('named')))
        .select(columnsOf('p', PERSON_COLUMNS))
        .select('named.display_name as matched_name')
        .where('named.workspace_id', '=', workspaceId)
        .where(sql<string>`lower(named.display_name)`, 'in', [...wanted.keys()])
        .execute();
      return rows.flatMap(({ matched_name, ...person }) => {
        const value = wanted.get(matched_name.toLowerCase());
        return value === undefined ? [] : [{ value, person: toPerson(person) }];
      });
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
        // Linking a handle takes it over from a contact, but never from another member.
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

    wasRemovedBefore: async (personId, before) => {
      const row = await trx
        .selectFrom('people')
        .select('id')
        .where('workspace_id', '=', workspaceId)
        .where('id', '=', personId)
        .where('removed_at', '<', before)
        .where('export_to', 'is', null)
        .executeTakeFirst();
      return row !== undefined;
    },

    finishRemoval: async (personId) => {
      await trx
        .updateTable('people')
        .set({ removed_at: null })
        .where('workspace_id', '=', workspaceId)
        .where('id', '=', personId)
        .execute();
    },
  };
}
