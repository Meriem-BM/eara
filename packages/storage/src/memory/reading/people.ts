import { type KnownPerson, membersCalled, nameKey, type PeopleReading } from '@eara/core';
import { sql } from 'kysely';
import { PERSON_COLUMNS } from '../../common/constants/columns.ts';
import { columnsOf, realIdOf, toPerson } from '../../common/utils/rows.ts';
import { literal } from '../../common/utils/search.ts';
import type { Tx } from '../../database/scope.ts';

export function peopleMethods(trx: Tx, workspaceId: string, personId: string): PeopleReading {
  const people = () =>
    trx.selectFrom('people').select(PERSON_COLUMNS).where('workspace_id', '=', workspaceId);

  const findPeopleByEmail: PeopleReading['findPeopleByEmail'] = async (emails) => {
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
      const rows = await trx
        .selectFrom('people as p')
        .innerJoin('people as real', (join) => join.on('real.id', '=', realIdOf('p')))
        .select(columnsOf('p', PERSON_COLUMNS))
        .select('real.display_name as real_name')
        .where('p.workspace_id', '=', workspaceId)
        .where('p.id', 'in', [...personIds])
        .execute();
      return rows.map(({ real_name, ...person }) =>
        toPerson({ ...person, display_name: real_name }),
      );
    },

    listOwnIds: () => idsOf(trx, workspaceId, personId),

    findPeopleCalled: async (nameOrEmail) => {
      const wanted = nameKey(nameOrEmail);
      if (wanted === '') return [];
      const rows = await knownPeople(trx, workspaceId, wanted)
        .where((eb) =>
          eb.or([
            eb(eb.fn('lower', ['p.display_name']), '=', wanted),
            eb(eb.fn('lower', ['p.display_name']), 'like', `${literal(wanted)} %`),
            eb.exists(
              eb
                .selectFrom('identities as i')
                .select('i.id')
                .whereRef('i.person_id', '=', 'p.id')
                .where('i.kind', '=', 'email')
                .where((inner) => inner(inner.fn('lower', ['i.value']), '=', wanted)),
            ),
          ]),
        )
        .execute();
      const known = rows.map((row) => ({ ...toKnownPerson(row), email: row.email ?? '' }));
      return membersCalled(known, nameOrEmail).map((person) => ({
        ...person,
        email: person.email === '' ? null : person.email,
      }));
    },

    describePeople: async (personIds) => {
      if (personIds.length === 0) return [];
      const rows = await knownPeople(trx, workspaceId, '')
        .where('p.id', 'in', [...personIds])
        .execute();
      return rows.map(toKnownPerson);
    },

    listMembers: async () => {
      const rows = await knownPeople(trx, workspaceId, '')
        .where('p.is_member', '=', true)
        .execute();
      return rows.map(toKnownPerson);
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

/** A person, and the contacts merged into them. */
export async function idsOf(trx: Tx, workspaceId: string, personId: string): Promise<string[]> {
  const rows = await trx
    .selectFrom('people as p')
    .select('p.id')
    .where('p.workspace_id', '=', workspaceId)
    .where(realIdOf('p'), '=', personId)
    .execute();
  return rows.map((row) => row.id);
}

/** Everyone each name could mean: their own name, or one heard in an earlier meeting. */
async function peopleByName(
  trx: Tx,
  workspaceId: string,
  names: readonly string[],
): Promise<Map<string, Set<string>>> {
  const keys = [...new Set(names.map(nameKey))];
  const named = await trx
    .selectFrom('people as p')
    .select(['p.display_name', realIdOf('p').as('id')])
    .where('p.workspace_id', '=', workspaceId)
    .where((eb) => eb(eb.fn('lower', ['p.display_name']), 'in', keys))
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
    .where(realIdOf('p'), 'in', [...personIds])
    .execute();
  return new Set(rows.map((row) => row.person_id));
}

/** Each with an email address: the one asked for if it is theirs, else the surest. */
const knownPeople = (trx: Tx, workspaceId: string, wanted: string) =>
  trx
    .selectFrom('people as p')
    .select(['p.id', 'p.display_name', 'p.is_member', 'p.removed_at', 'p.created_at'])
    .select(realIdOf('p').as('real_id'))
    .select((eb) =>
      eb
        .selectFrom('identities as i')
        .select('i.value')
        .whereRef('i.person_id', '=', 'p.id')
        .where('i.kind', '=', 'email')
        .orderBy(sql`lower(i.value) = ${wanted}`, 'desc')
        .orderBy('i.confidence', 'desc')
        .orderBy('i.value')
        .limit(1)
        .as('email'),
    )
    .where('p.workspace_id', '=', workspaceId)
    .orderBy('p.created_at')
    .orderBy('p.id');

type KnownPersonRow = Awaited<
  ReturnType<ReturnType<typeof knownPeople>['executeTakeFirstOrThrow']>
>;

const toKnownPerson = (row: KnownPersonRow): KnownPerson => ({
  id: row.id,
  realId: row.real_id,
  name: row.display_name,
  email: row.email,
  isMember: row.is_member === true,
  beingErased: row.removed_at !== null,
  createdAt: row.created_at,
});

/** The handles of one kind we know, each with the person who really holds it. */
const identities = (trx: Tx, workspaceId: string, kind: 'email' | 'meeting_name') =>
  trx
    .selectFrom('identities as i')
    .innerJoin('people as p', 'p.id', 'i.person_id')
    .select(['i.value', realIdOf('p').as('person_id')])
    .where('i.workspace_id', '=', workspaceId)
    .where('i.kind', '=', kind);
