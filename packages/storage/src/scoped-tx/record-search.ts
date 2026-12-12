import type { AsOf, ScopedTx } from '@eara/core';
import type { ExpressionBuilder } from 'kysely';
import type { DB, Records } from '../generated/db.ts';
import { toRecord } from '../mappers.ts';
import type { ScopedTransaction } from '../scope.ts';
import { matchesText, textRank } from '../text-search.ts';
import { cosineDistance, cosineSimilarity, enableIterativeScan } from '../vectors.ts';
import { currentRecordsFor, liveRecordsFor } from './record-visibility.ts';

type SearchMethods = Pick<
  ScopedTx,
  | 'searchRecordsByVector'
  | 'searchRecordsByText'
  | 'findRecordsByEntityNames'
  | 'findRecordsByPeople'
  | 'findRecordsByThreadTitles'
  | 'listRecords'
>;

type RecordsExpression = ExpressionBuilder<DB & { r: Records }, 'r'>;

/** Is the record linked to an entity with one of these names (canonical or alias)? */
const mentionsEntityNamed = (eb: RecordsExpression, names: readonly string[]) => {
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

/** Said or held by one of these people, or by someone whose name is (or starts with) one of these names. */
const byPeople = (
  eb: RecordsExpression,
  names: readonly string[],
  personIds: readonly string[],
) => {
  const named = eb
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
  const people = (column: 'r.asserted_by' | 'r.held_by') =>
    personIds.length === 0
      ? eb(column, 'in', named)
      : eb.or([eb(column, 'in', named), eb(column, 'in', personIds)]);
  return eb.or([people('r.asserted_by'), people('r.held_by')]);
};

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
  trx: ScopedTransaction,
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
  trx: ScopedTransaction,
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

export function recordSearchMethods(trx: ScopedTransaction, workspaceId: string): SearchMethods {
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
        .where((eb) => byPeople(eb, usable, personIds))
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

    listRecords: async ({ kind, entityName, includeHistory, limit }) => {
      const base = includeHistory
        ? liveRecordsFor(trx, workspaceId)
        : currentRecordsFor(trx, workspaceId, null);
      const ofKind = kind === null ? base : base.where('r.kind', '=', kind);
      const named =
        entityName === null ? ofKind : ofKind.where((eb) => mentionsEntityNamed(eb, [entityName]));
      const rows = await named
        .orderBy('r.valid_from', 'desc')
        .orderBy('r.recorded_at', 'desc')
        .orderBy('r.id')
        .limit(limit)
        .execute();
      return rows.map(toRecord);
    },
  };
}
