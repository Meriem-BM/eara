import { nameKey, type ScopedTx } from '@eara/core';
import { PERSON_COLUMNS } from '../../common/constants/columns.ts';
import { toPerson } from '../../common/utils/rows.ts';
import type { Tx } from '../../database/scope.ts';

type PeopleMethods = Pick<
  ScopedTx,
  'findPerson' | 'listPeople' | 'findPeopleByEmail' | 'matchParticipants'
>;

export function peopleMethods(trx: Tx, workspaceId: string): PeopleMethods {
  const people = () =>
    trx.selectFrom('people').select(PERSON_COLUMNS).where('workspace_id', '=', workspaceId);

  const findPeopleByEmail: PeopleMethods['findPeopleByEmail'] = async (emails) => {
    if (emails.length === 0) return [];
    const rows = await identities(trx, workspaceId, 'email')
      .where((eb) => eb(eb.fn('lower', ['i.value']), 'in', [...new Set(emails.map(nameKey))]))
      .execute();
    const byEmail = new Map(rows.map((row) => [nameKey(row.value), row.person_id]));
    return emails.map((email) => byEmail.get(nameKey(email)) ?? null);
  };

  return {
    findPerson: async (personId) => {
      const row = await people().where('id', '=', personId).executeTakeFirst();
      return row === undefined ? null : toPerson(row);
    },

    listPeople: async (personIds) => {
      if (personIds.length === 0) return [];
      const rows = await people()
        .where('id', 'in', [...personIds])
        .execute();
      return rows.map(toPerson);
    },

    findPeopleByEmail,

    matchParticipants: async (participants) => {
      // An empty room. `in ()` isn't valid SQL.
      if (participants.length === 0) return [];
      const emails = participants.flatMap(({ email }) => email ?? []);
      const found = await findPeopleByEmail(emails);
      const byEmail = new Map(emails.map((email, index) => [email, found[index] ?? null]));
      const byName = await peopleByName(
        trx,
        workspaceId,
        participants.map(({ name }) => name),
      );
      const withEmail = await peopleWithEmail(
        trx,
        workspaceId,
        [...byName.values()].flatMap((ids) => [...ids]),
      );

      return participants.map(({ name, email }) => {
        const known = email === null ? null : (byEmail.get(email) ?? null);
        if (known !== null) return known;
        // When two people have this name, a guess could tell one of them the other's memory.
        const [only, ...others] = byName.get(nameKey(name)) ?? [];
        if (only === undefined || others.length > 0) return null;
        // They came with another email, so they may be a guest with the same name.
        return email !== null && withEmail.has(only) ? null : only;
      });
    },
  };
}

/** Everyone each name could mean: their own name, or one heard in an earlier meeting. */
async function peopleByName(
  trx: Tx,
  workspaceId: string,
  names: readonly string[],
): Promise<Map<string, Set<string>>> {
  const keys = [...new Set(names.map(nameKey))];
  const named = await trx
    .selectFrom('people')
    .select(['id', 'display_name'])
    .where('workspace_id', '=', workspaceId)
    .where('merged_into', 'is', null)
    .where((eb) => eb(eb.fn('lower', ['display_name']), 'in', keys))
    .execute();
  const heard = await identities(trx, workspaceId, 'meeting_name')
    .where((eb) => eb(eb.fn('lower', ['i.value']), 'in', keys))
    .execute();

  const byName = new Map<string, Set<string>>();
  const add = (name: string, personId: string) =>
    byName.set(nameKey(name), (byName.get(nameKey(name)) ?? new Set()).add(personId));
  for (const row of named) add(row.display_name, row.id);
  for (const row of heard) add(row.value, row.person_id);
  return byName;
}

/** Which of these people have an email address we know. */
async function peopleWithEmail(
  trx: Tx,
  workspaceId: string,
  personIds: readonly string[],
): Promise<Set<string>> {
  if (personIds.length === 0) return new Set();
  const rows = await identities(trx, workspaceId, 'email')
    .where('i.person_id', 'in', [...personIds])
    .execute();
  return new Set(rows.map((row) => row.person_id));
}

const identities = (trx: Tx, workspaceId: string, kind: 'email' | 'meeting_name') =>
  trx
    .selectFrom('identities as i')
    .innerJoin('people as p', 'p.id', 'i.person_id')
    .select(['i.value', 'i.person_id'])
    .where('i.workspace_id', '=', workspaceId)
    .where('i.kind', '=', kind)
    .where('p.merged_into', 'is', null);
