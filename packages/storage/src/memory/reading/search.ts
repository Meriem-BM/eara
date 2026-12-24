import type { AsOf, PeopleRef, ScopedTx, SearchFilter, VectorQuery } from '@eara/core';
import { type ExpressionBuilder, sql } from 'kysely';
import { toRecord } from '../../common/utils/rows.ts';
import {
  cosineDistance,
  cosineSimilarity,
  enableIterativeScan,
  matchesText,
  textRank,
} from '../../common/utils/search.ts';
import type { Tx } from '../../database/scope.ts';
import type { DB, Records } from '../../generated/db.ts';
import { currentRecords, liveRecords } from './current.ts';

// Finds records by meaning, words, name, person or conversation.

type SearchMethods = Pick<
  ScopedTx,
  | 'searchRecordsByVector'
  | 'searchRecordsByText'
  | 'findRecordsByEntityNames'
  | 'findRecordsByPeople'
  | 'findRecordsByThreadTitles'
  | 'listRecords'
  | 'countRecords'
>;

export type RecordsExpression = ExpressionBuilder<DB & { r: Records }, 'r'>;

export function searchMethods(trx: Tx, workspaceId: string): SearchMethods {
  return {
    searchRecordsByVector: async (query) => {
      await enableIterativeScan().execute(trx);
      const rows = await nearestRecords(trx, workspaceId, query).execute();
      return rows
        .map(({ similarity, ...row }) => ({ record: toRecord(row), similarity }))
        .sort((a, b) => b.similarity - a.similarity);
    },

    searchRecordsByText: async ({ text, limit, ...within }) => {
      if (text.trim() === '') return [];
      const rows = await searchableRecords(trx, workspaceId, within)
        .where(matchesText('r.tsv', text))
        .orderBy(textRank('r.tsv', text), 'desc')
        .orderBy('r.id')
        .limit(limit)
        .execute();
      return rows.map(toRecord);
    },

    findRecordsByEntityNames: async ({ names, limit, ...within }) => {
      if (names.length === 0) return [];
      const rows = await searchableRecords(trx, workspaceId, within)
        .where((eb) => mentionsEntityNamed(eb, names))
        .orderBy('r.valid_from', 'desc')
        .orderBy('r.recorded_at', 'desc')
        .orderBy('r.id')
        .limit(limit)
        .execute();
      return rows.map(toRecord);
    },

    findRecordsByPeople: async ({ names, personIds, limit, ...within }) => {
      const usable = names.map((name) => name.trim()).filter((name) => name !== '');
      if (usable.length === 0 && personIds.length === 0) return [];
      const rows = await searchableRecords(trx, workspaceId, within)
        .where((eb) => byPeople(eb, { names: usable, personIds }))
        .orderBy('r.valid_from', 'desc')
        .orderBy('r.recorded_at', 'desc')
        .orderBy('r.id')
        .limit(limit)
        .execute();
      return rows.map(toRecord);
    },

    findRecordsByThreadTitles: async ({ titles, limit, ...within }) => {
      const usable = titles.map((title) => title.trim()).filter((title) => title !== '');
      if (usable.length === 0) return [];
      const rows = await searchableRecords(trx, workspaceId, within)
        .where((eb) => fromThreadTitled(eb, usable))
        .orderBy('r.valid_from', 'desc')
        .orderBy('r.recorded_at', 'desc')
        .orderBy('r.id')
        .limit(limit)
        .execute();
      return rows.map(toRecord);
    },

    listRecords: async (query) => {
      const { kind, entityName, includeHistory, heldBy, dueBy, commitmentState, limit } = query;
      const asOf = query.asOf ?? null;
      let named = includeHistory
        ? liveRecords(trx, workspaceId)
        : currentRecords(trx, workspaceId, asOf);
      if (includeHistory && asOf !== null) named = named.where('r.recorded_at', '<=', asOf);
      if (kind !== null) named = named.where('r.kind', '=', kind);
      if (entityName !== null) named = named.where((eb) => mentionsEntityNamed(eb, [entityName]));
      if (heldBy !== undefined) named = named.where((eb) => namesPerson(eb, 'r.held_by', heldBy));
      if (commitmentState !== undefined) {
        named = named.where('r.commitment_state', '=', commitmentState);
      }
      if (dueBy !== undefined) {
        // The dates compare as text. A record without one is left out.
        named = named.where(
          sql<string>`r.attrs->>'dueDate'`,
          '<=',
          dueBy.toISOString().slice(0, 10),
        );
      }
      const rows = await named
        .orderBy('r.valid_from', 'desc')
        .orderBy('r.recorded_at', 'desc')
        .orderBy('r.id')
        .limit(limit)
        .execute();
      return rows.map(toRecord);
    },

    countRecords: async (today) => {
      const day = today.toISOString().slice(0, 10);
      // Nothing changes a promise when its due day passes, so we compare the day to know it is late.
      const open = sql<boolean>`c.kind = 'commitment' and c.commitment_state in ('open', 'overdue')`;
      return trx
        .selectFrom(currentRecords(trx, workspaceId, null).as('c'))
        .select([
          sql<number>`count(*)::int`.as('current'),
          sql<number>`(count(*) filter (where ${open}))::int`.as('openCommitments'),
          sql<number>`(count(*) filter (where ${open} and c.attrs->>'dueDate' < ${day}))::int`.as(
            'lateCommitments',
          ),
        ])
        .executeTakeFirstOrThrow();
    },
  };
}

/** The records closest in meaning. Their order lets the vector index records_vec_current answer it. */
export const nearestRecords = (
  trx: Tx,
  workspaceId: string,
  { embedding, limit, ...within }: VectorQuery,
) =>
  searchableRecords(trx, workspaceId, within)
    .select(cosineSimilarity('r.embedding', embedding).as('similarity'))
    .orderBy(cosineDistance('r.embedding', embedding))
    .limit(limit);

/** What a search looks through: current records, as far as the filter lets them in. */
function searchableRecords(
  trx: Tx,
  workspaceId: string,
  { asOf, only }: { asOf: AsOf; only?: SearchFilter },
) {
  let records = currentRecords(trx, workspaceId, asOf);
  if (only === undefined) return records;
  if (only.kinds.length > 0) records = records.where('r.kind', 'in', [...only.kinds]);
  if (only.from !== null) records = records.where('r.valid_from', '>=', only.from);
  if (only.to !== null) records = records.where('r.valid_from', '<=', only.to);
  return records;
}

/** About something with one of these names, or known by it. */
export const mentionsEntityNamed = (eb: RecordsExpression, names: readonly string[]) => {
  const lowered = names.map((name) => name.toLowerCase());
  return eb.exists(
    eb
      .selectFrom('record_entities as re')
      .innerJoin('entities as e', 'e.id', 're.entity_id')
      .select('re.record_id')
      .whereRef('re.record_id', '=', 'r.id')
      .where((inner) =>
        inner.or([
          inner(inner.fn('lower', ['e.canonical_name']), 'in', lowered),
          inner.exists(
            inner
              .selectFrom('entity_aliases as a')
              .select('a.entity_id')
              .whereRef('a.entity_id', '=', 'e.id')
              .where((alias) => alias(alias.fn('lower', ['a.alias']), 'in', lowered)),
          ),
        ]),
      ),
  );
};

/** Said or held by one of these people. */
const byPeople = (eb: RecordsExpression, people: PeopleRef) =>
  eb.or([namesPerson(eb, 'r.asserted_by', people), namesPerson(eb, 'r.held_by', people)]);

/** This column holds one of these people, by name or by id. */
const namesPerson = (
  eb: RecordsExpression,
  column: 'r.asserted_by' | 'r.held_by',
  { names, personIds }: PeopleRef,
) => {
  const byName = eb(column, 'in', peopleNamed(eb, names));
  return personIds.length === 0 ? byName : eb.or([byName, eb(column, 'in', [...personIds])]);
};

/** People with this full name, or this first name. */
const peopleNamed = (eb: RecordsExpression, names: readonly string[]) =>
  eb
    .selectFrom('people as p')
    .select('p.id')
    .where((inner) =>
      inner.or(
        names.flatMap((name) => [
          inner(inner.fn('lower', ['p.display_name']), '=', name.toLowerCase()),
          inner(inner.fn('lower', ['p.display_name']), 'like', `${literal(name)} %`),
        ]),
      ),
    );

/** From a conversation with one of these phrases in its title. */
const fromThreadTitled = (eb: RecordsExpression, titles: readonly string[]) =>
  eb.exists(
    eb
      .selectFrom('record_sources as rs')
      .innerJoin('episodes as e', 'e.id', 'rs.episode_id')
      .innerJoin('threads as t', 't.id', 'e.thread_id')
      .select('rs.record_id')
      .whereRef('rs.record_id', '=', 'r.id')
      .where((inner) =>
        inner.or(
          titles.map((title) =>
            inner(inner.fn('lower', ['t.title']), 'like', `%${literal(title)}%`),
          ),
        ),
      ),
  );

/** Escapes % and _, which mean something else in a LIKE pattern. */
const literal = (text: string) => text.toLowerCase().replace(/[\\%_]/g, (char) => `\\${char}`);
