import type { ScopedTx } from '@eara/core';
import { sql } from 'kysely';
import { fromSql } from 'pgvector';
import { toRecord } from '../../common/rows.ts';
import type { Tx } from '../../connection/scope.ts';
import { mentionsEntityNamed, type RecordsExpression } from './record-search.ts';
import { currentRecordsFor } from './record-visibility.ts';

type MeetingMethods = Pick<ScopedTx, 'loadMeetingRecords'>;

/** From a thread in this series. */
const fromSeries = (eb: RecordsExpression, seriesKey: string) =>
  eb.exists(
    eb
      .selectFrom('record_sources as rs')
      .innerJoin('episodes as ep', 'ep.id', 'rs.episode_id')
      .innerJoin('threads as t', 't.id', 'ep.thread_id')
      .select('rs.record_id')
      .whereRef('rs.record_id', '=', 'r.id')
      .where('t.series_key', '=', seriesKey),
  );

export function meetingMethods(trx: Tx, workspaceId: string): MeetingMethods {
  return {
    loadMeetingRecords: async ({ seriesKey, holderIds, entityNames, limit }) => {
      const rows = await currentRecordsFor(trx, workspaceId, null)
        // Read back as text: the driver has no halfvec parser.
        .select(sql<string>`r.embedding::text`.as('embedding_text'))
        .where((eb) =>
          eb.or([
            ...(seriesKey === null ? [] : [fromSeries(eb, seriesKey)]),
            ...(holderIds.length === 0
              ? []
              : [
                  eb.and([eb('r.held_by', 'in', holderIds), eb('r.commitment_state', '=', 'open')]),
                ]),
            ...(entityNames.length === 0 ? [] : [mentionsEntityNamed(eb, entityNames)]),
          ]),
        )
        .orderBy('r.valid_from', 'desc')
        .orderBy('r.id')
        .limit(limit)
        .execute();
      return rows.map(({ embedding_text, ...row }) => {
        const vector = fromSql(embedding_text);
        if (!Array.isArray(vector)) throw new Error('record embedding is not a dense vector');
        return { record: toRecord(row), embedding: Float32Array.from(vector) };
      });
    },
  };
}
