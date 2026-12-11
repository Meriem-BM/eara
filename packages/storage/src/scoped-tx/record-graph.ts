import type { ScopedTx } from '@eara/core';
import { EPISODE_COLUMNS, toEpisode, toRecord } from '../mappers.ts';
import type { ScopedTransaction } from '../scope.ts';
import { currentRecordsFor, liveRecordsFor } from './record-visibility.ts';

type GraphMethods = Pick<
  ScopedTx,
  'getRecords' | 'filterCurrent' | 'listEdges' | 'listChainVersions' | 'listRecordSources'
>;

export function recordGraphMethods(trx: ScopedTransaction, workspaceId: string): GraphMethods {
  const liveRecords = () => liveRecordsFor(trx, workspaceId);

  return {
    getRecords: async (recordIds, asOf) => {
      if (recordIds.length === 0) return [];
      const query = liveRecords().where('r.id', 'in', [...recordIds]);
      const rows = await (asOf === null
        ? query
        : query.where('r.recorded_at', '<=', asOf)
      ).execute();
      return rows.map(toRecord);
    },

    filterCurrent: async (recordIds, asOf) => {
      if (recordIds.length === 0) return [];
      const rows = await currentRecordsFor(trx, workspaceId, asOf)
        .where('r.id', 'in', [...recordIds])
        .execute();
      return rows.map((row) => row.id);
    },

    // RLS checks both endpoints; deleted endpoints must also be excluded.
    listEdges: async ({ recordIds, kinds, asOf }) => {
      if (recordIds.length === 0 || kinds.length === 0) return [];
      const ids = [...recordIds];
      const query = trx
        .selectFrom('record_edges as e')
        .innerJoin('records as f', 'f.id', 'e.from_id')
        .innerJoin('records as t', 't.id', 'e.to_id')
        .select([
          'e.from_id',
          'e.to_id',
          'e.kind',
          'e.created_by',
          'e.confidence',
          'e.resolved',
          'e.recorded_at',
        ])
        .where('f.workspace_id', '=', workspaceId)
        .where('f.retracted_at', 'is', null)
        .where('t.retracted_at', 'is', null)
        .where('e.kind', 'in', [...kinds])
        .where((eb) => eb.or([eb('e.from_id', 'in', ids), eb('e.to_id', 'in', ids)]));
      const rows = await (asOf === null
        ? query
        : query.where('e.recorded_at', '<=', asOf)
      ).execute();
      return rows.map((row) => ({
        fromId: row.from_id,
        toId: row.to_id,
        kind: row.kind,
        createdBy: row.created_by,
        confidence: row.confidence,
        resolved: row.resolved,
        recordedAt: row.recorded_at,
      }));
    },

    listChainVersions: async (chainIds, asOf) => {
      if (chainIds.length === 0) return [];
      const query = liveRecords().where('r.chain_id', 'in', [...chainIds]);
      const rows = await (asOf === null ? query : query.where('r.recorded_at', '<=', asOf))
        .orderBy('r.chain_id')
        .orderBy('r.version')
        .execute();
      return rows.map(toRecord);
    },

    listRecordSources: async (recordIds) => {
      if (recordIds.length === 0) return [];
      const rows = await trx
        .selectFrom('record_sources as s')
        .innerJoin('records as r', 'r.id', 's.record_id')
        .innerJoin('episodes as e', 'e.id', 's.episode_id')
        .select(['s.record_id', 's.quote', 's.char_start', 's.char_end'])
        .select(EPISODE_COLUMNS.map((column) => `e.${column}` as const))
        .where('r.workspace_id', '=', workspaceId)
        .where('r.retracted_at', 'is', null)
        .where('e.deleted_at', 'is', null)
        .where('s.record_id', 'in', [...recordIds])
        .orderBy('e.occurred_at')
        .orderBy('e.id')
        .execute();
      return rows.map(({ record_id, quote, char_start, char_end, ...episode }) => ({
        recordId: record_id,
        quote,
        charStart: char_start,
        charEnd: char_end,
        episode: toEpisode(episode),
      }));
    },
  };
}
