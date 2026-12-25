import type { ScopedTx } from '@eara/core';
import { sql } from 'kysely';
import { fromSql } from 'pgvector';
import { toRecord } from '../../common/utils/rows.ts';
import type { Tx } from '../../database/scope.ts';
import { currentRecords } from './current.ts';
import { mentionsEntityNamed, namesPerson, type RecordsExpression } from './search.ts';

// What a meeting is likely to touch, loaded ahead of time.

type MeetingMethods = Pick<ScopedTx, 'loadMeetingRecords'>;

export function meetingMethods(trx: Tx, workspaceId: string): MeetingMethods {
  return {
    loadMeetingRecords: async ({ seriesKey, holderIds, entityNames, limit }) => {
      const rows = await currentRecords(trx, workspaceId, null)
        // As text, because the driver can't read vectors.
        .select(sql<string>`r.embedding::text`.as('embedding_text'))
        .where((eb) =>
          eb.or([
            ...(seriesKey === null ? [] : [fromSeries(eb, seriesKey)]),
            ...(holderIds.length === 0
              ? []
              : [
                  eb.and([
                    namesPerson(eb, 'r.held_by', { names: [], personIds: holderIds }),
                    eb('r.commitment_state', '=', 'open'),
                  ]),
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

/** From an earlier meeting of the same series. */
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
