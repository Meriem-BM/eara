import type { RecordEdge, ScopedTx } from '@eara/core';
import { EPISODE_COLUMNS } from '../../common/constants/columns.ts';
import { columnsOf, toEpisode, toRecord } from '../../common/utils/rows.ts';
import type { Tx } from '../../database/scope.ts';
import { currentRecords, liveRecords } from './current.ts';

// How records relate: their versions, their links to each other, and where each was said.

type GraphMethods = Pick<
  ScopedTx,
  | 'getRecords'
  | 'filterCurrent'
  | 'listEdges'
  | 'listOpenContradictions'
  | 'listReplacedDecisions'
  | 'listChainVersions'
  | 'listRecordSources'
>;

export function graphMethods(trx: Tx, workspaceId: string): GraphMethods {
  const currentIds = () => currentRecords(trx, workspaceId, null).clearSelect().select('r.id');

  // Row-level security hides a link when either record is hidden. We leave out forgotten ones.
  const visibleEdges = () =>
    trx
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
      .where('t.retracted_at', 'is', null);

  return {
    getRecords: async (recordIds, asOf) => {
      if (recordIds.length === 0) return [];
      const query = liveRecords(trx, workspaceId).where('r.id', 'in', [...recordIds]);
      const rows = await (asOf === null
        ? query
        : query.where('r.recorded_at', '<=', asOf)
      ).execute();
      return rows.map(toRecord);
    },

    filterCurrent: async (recordIds, asOf) => {
      if (recordIds.length === 0) return [];
      const rows = await currentRecords(trx, workspaceId, asOf)
        .where('r.id', 'in', [...recordIds])
        .execute();
      return rows.map((row) => row.id);
    },

    listEdges: async ({ recordIds, kinds, asOf }) => {
      if (recordIds.length === 0 || kinds.length === 0) return [];
      const ids = [...recordIds];
      const query = visibleEdges()
        .where('e.kind', 'in', [...kinds])
        .where((eb) => eb.or([eb('e.from_id', 'in', ids), eb('e.to_id', 'in', ids)]));
      const rows = await (asOf === null
        ? query
        : query.where('e.recorded_at', '<=', asOf)
      ).execute();
      return rows.map(toEdge);
    },

    listOpenContradictions: async (limit) => {
      const rows = await visibleEdges()
        .where('e.kind', '=', 'contradicts')
        .where('e.resolved', '=', false)
        .where('e.from_id', 'in', currentIds())
        .where('e.to_id', 'in', currentIds())
        .orderBy('e.recorded_at', 'desc')
        .orderBy('e.from_id')
        .limit(limit)
        .execute();
      return rows.map(toEdge);
    },

    listReplacedDecisions: async (since, limit) => {
      const rows = await visibleEdges()
        .where('e.kind', '=', 'supersedes')
        .where('e.recorded_at', '>=', since)
        .where('f.kind', '=', 'decision')
        .where('e.from_id', 'in', currentIds())
        .orderBy('e.recorded_at', 'desc')
        .orderBy('e.from_id')
        .limit(limit)
        .execute();
      return rows.map(toEdge);
    },

    listChainVersions: async (chainIds, asOf) => {
      if (chainIds.length === 0) return [];
      const query = liveRecords(trx, workspaceId).where('r.chain_id', 'in', [...chainIds]);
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
        .select(columnsOf('e', EPISODE_COLUMNS))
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

const toEdge = (row: {
  from_id: string;
  to_id: string;
  kind: RecordEdge['kind'];
  created_by: string;
  confidence: number;
  resolved: boolean;
  recorded_at: Date;
}): RecordEdge => ({
  fromId: row.from_id,
  toId: row.to_id,
  kind: row.kind,
  createdBy: row.created_by,
  confidence: row.confidence,
  resolved: row.resolved,
  recordedAt: row.recorded_at,
});
