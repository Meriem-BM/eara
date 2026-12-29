import {
  type AsOf,
  nameKey,
  type SearchFilter,
  type SearchReading,
  type VectorQuery,
} from '@eara/core';
import { sql } from 'kysely';
import { ENTITY_COLUMNS } from '../../common/constants/columns.ts';
import { toEntity, toRecord } from '../../common/utils/rows.ts';
import {
  cosineDistance,
  cosineSimilarity,
  enableIterativeScan,
  matchesText,
  textRank,
} from '../../common/utils/search.ts';
import type { Tx } from '../../database/scope.ts';
import { currentRecords, liveRecords } from './current.ts';
import { byPeople, mentionsEntityNamed, namesPerson, saidInThread } from './record-filters.ts';

// Finds records by meaning, words, name, person or conversation.

export function searchMethods(trx: Tx, workspaceId: string): SearchReading {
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

    findEntitiesCalled: async (name) => {
      const rows = await trx
        .selectFrom('entities')
        .select(ENTITY_COLUMNS)
        .where('workspace_id', '=', workspaceId)
        .where((eb) => eb(eb.fn('lower', ['canonical_name']), '=', nameKey(name)))
        .orderBy('created_at')
        .orderBy('id')
        .execute();
      return rows.map(toEntity);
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

    listRecords: async (query) => {
      const { kind, entityName, includeHistory, heldBy, dueBy, commitmentState, threadId, limit } =
        query;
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
      if (threadId !== undefined) named = named.where((eb) => saidInThread(eb, threadId));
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
