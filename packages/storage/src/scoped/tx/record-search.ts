import type { AsOf, PeopleRef, ScopedTx } from '@eara/core';
import { type ExpressionBuilder, sql } from 'kysely';
import { toRecord } from '../../common/rows.ts';
import { matchesText, textRank } from '../../common/text-search.ts';
import { cosineDistance, cosineSimilarity, enableIterativeScan } from '../../common/vectors.ts';
import type { Tx } from '../../connection/scope.ts';
import type { DB, Records } from '../../generated/db.ts';
import { currentRecordsFor, liveRecordsFor } from './record-visibility.ts';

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

/** Is the record linked to an entity with one of these names (canonical or alias)? */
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

/** A LIKE pattern that matches `text` literally: its own % and _ are not wildcards. */
const literal = (text: string) => text.toLowerCase().replace(/[\\%_]/g, (char) => `\\${char}`);

/** People with one of these names: the whole display name, or its first part ("Sara"). */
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

/** The column names one of these people, by name or by id. */
const namesPerson = (
  eb: RecordsExpression,
  column: 'r.asserted_by' | 'r.held_by',
  { names, personIds }: PeopleRef,
) => {
  const byName = eb(column, 'in', peopleNamed(eb, names));
  return personIds.length === 0 ? byName : eb.or([byName, eb(column, 'in', [...personIds])]);
};

/** Said or held by one of these people. */
const byPeople = (eb: RecordsExpression, people: PeopleRef) =>
  eb.or([namesPerson(eb, 'r.asserted_by', people), namesPerson(eb, 'r.held_by', people)]);

/** From a thread whose title contains one of these phrases. */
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

/** Ordered by distance with `retracted_at IS NULL`, so records_vec_current can serve it. */
export const nearestRecordsFor = (
  trx: Tx,
  workspaceId: string,
  embedding: Float32Array,
  asOf: AsOf,
  limit: number,
) =>
  currentRecordsFor(trx, workspaceId, asOf)
    .select(cosineSimilarity('r.embedding', embedding).as('similarity'))
    .orderBy(cosineDistance('r.embedding', embedding))
    .limit(limit);

const textMatchingRecordsFor = (
  trx: Tx,
  workspaceId: string,
  text: string,
  asOf: AsOf,
  limit: number,
) =>
  currentRecordsFor(trx, workspaceId, asOf)
    .where(matchesText('r.tsv', text))
    .orderBy(textRank('r.tsv', text), 'desc')
    .orderBy('r.id')
    .limit(limit);

export function recordSearchMethods(trx: Tx, workspaceId: string): SearchMethods {
  return {
    searchRecordsByVector: async ({ embedding, asOf, limit }) => {
      await enableIterativeScan().execute(trx);
      const rows = await nearestRecordsFor(trx, workspaceId, embedding, asOf, limit).execute();
      return rows
        .map(({ similarity, ...row }) => ({ record: toRecord(row), similarity }))
        .sort((a, b) => b.similarity - a.similarity);
    },

    searchRecordsByText: async ({ text, asOf, limit }) => {
      if (text.trim() === '') return [];
      const rows = await textMatchingRecordsFor(trx, workspaceId, text, asOf, limit).execute();
      return rows.map(toRecord);
    },

    findRecordsByEntityNames: async ({ names, asOf, limit }) => {
      if (names.length === 0) return [];
      const rows = await currentRecordsFor(trx, workspaceId, asOf)
        .where((eb) => mentionsEntityNamed(eb, names))
        .orderBy('r.valid_from', 'desc')
        .orderBy('r.recorded_at', 'desc')
        .orderBy('r.id')
        .limit(limit)
        .execute();
      return rows.map(toRecord);
    },

    findRecordsByPeople: async ({ names, personIds, asOf, limit }) => {
      const usable = names.map((name) => name.trim()).filter((name) => name !== '');
      if (usable.length === 0 && personIds.length === 0) return [];
      const rows = await currentRecordsFor(trx, workspaceId, asOf)
        .where((eb) => byPeople(eb, { names: usable, personIds }))
        .orderBy('r.valid_from', 'desc')
        .orderBy('r.recorded_at', 'desc')
        .orderBy('r.id')
        .limit(limit)
        .execute();
      return rows.map(toRecord);
    },

    findRecordsByThreadTitles: async ({ titles, asOf, limit }) => {
      const usable = titles.map((title) => title.trim()).filter((title) => title !== '');
      if (usable.length === 0) return [];
      const rows = await currentRecordsFor(trx, workspaceId, asOf)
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
        ? liveRecordsFor(trx, workspaceId)
        : currentRecordsFor(trx, workspaceId, asOf);
      if (includeHistory && asOf !== null) named = named.where('r.recorded_at', '<=', asOf);
      if (kind !== null) named = named.where('r.kind', '=', kind);
      if (entityName !== null) named = named.where((eb) => mentionsEntityNamed(eb, [entityName]));
      if (heldBy !== undefined) named = named.where((eb) => namesPerson(eb, 'r.held_by', heldBy));
      if (commitmentState !== undefined) {
        named = named.where('r.commitment_state', '=', commitmentState);
      }
      if (dueBy !== undefined) {
        // ISO dates compare as text; no due date compares as NULL, so it's left out.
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
      // Lateness comes from the due day: nothing rewrites a promise's state when it passes.
      const open = sql<boolean>`c.kind = 'commitment' and c.commitment_state in ('open', 'overdue')`;
      return trx
        .selectFrom(currentRecordsFor(trx, workspaceId, null).as('c'))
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
