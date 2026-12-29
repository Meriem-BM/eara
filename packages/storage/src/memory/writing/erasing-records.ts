import type { RecordsBy, SourceLocation } from '@eara/core';
import type { ErasingWriting } from '@eara/core/system-store';
import { sql } from 'kysely';
import { RECORD_COLUMNS } from '../../common/constants/columns.ts';
import { expectOneRow } from '../../common/errors/database.ts';
import { anyOf } from '../../common/utils/ids.ts';
import { columnsOf, toRecord } from '../../common/utils/rows.ts';
import type { Tx } from '../../database/scope.ts';

// Forgetting memories, and the names that only they mentioned.

type RecordErasing = Pick<
  ErasingWriting,
  | 'listRecordsWithSources'
  | 'findPreviousVersion'
  | 'retractRecord'
  | 'reopenRecord'
  | 'clearSourceQuote'
  | 'removeRecordSources'
>;

export function recordErasingMethods(trx: Tx, workspaceId: string): RecordErasing {
  /** The ids of the records `by` asks for. */
  const recordIds = (by: RecordsBy) => {
    if ('recordIds' in by) {
      return trx.selectFrom('records').select('id').where('id', '=', anyOf(by.recordIds));
    }
    if ('audienceSetIds' in by) {
      return trx
        .selectFrom('records')
        .select('id')
        .where('audience_set_id', '=', anyOf(by.audienceSetIds));
    }
    const sourced = trx
      .selectFrom('record_sources as s')
      .innerJoin('episodes as e', 'e.id', 's.episode_id')
      .select('s.record_id as id')
      .where('e.workspace_id', '=', workspaceId);
    return 'threadId' in by
      ? sourced.where('e.thread_id', '=', by.threadId)
      : sourced.where('e.id', '=', anyOf(by.episodeIds));
  };

  /** What was merged into a topic that goes stays together, under the oldest of the names left. */
  const handOverDuplicates = async (goneIds: readonly string[]) => {
    const left = await trx
      .selectFrom('entities')
      .select(['id', 'merged_into'])
      .where('merged_into', '=', anyOf(goneIds))
      .where('id', '<>', sql<string>`ALL(${[...goneIds]}::uuid[])`)
      .orderBy('created_at')
      .orderBy('id')
      .execute();
    const heirs = new Map<string | null, string>();
    for (const { id, merged_into } of left) {
      if (!heirs.has(merged_into)) heirs.set(merged_into, id);
    }
    for (const [goneId, heirId] of heirs) {
      await trx
        .updateTable('entities')
        .set({ merged_into: sql`nullif(${heirId}::uuid, id)` })
        .where('merged_into', '=', goneId)
        .execute();
    }
  };

  return {
    listRecordsWithSources: async (by) => {
      const rows = await trx
        .selectFrom('records as r')
        .innerJoin('record_sources as s', 's.record_id', 'r.id')
        .innerJoin('episodes as e', 'e.id', 's.episode_id')
        .select(columnsOf('r', RECORD_COLUMNS))
        .select(['s.episode_id', 's.quote', 's.char_start', 's.char_end'])
        .select(['e.thread_id', 'e.audience_set_id as source_audience_set_id'])
        .where('r.workspace_id', '=', workspaceId)
        .where('r.id', 'in', recordIds(by))
        .orderBy('r.id')
        .orderBy('s.episode_id')
        .execute();

      const byRecord = new Map<string, { row: (typeof rows)[number]; sources: SourceLocation[] }>();
      for (const row of rows) {
        const entry = byRecord.get(row.id) ?? { row, sources: [] };
        entry.sources.push({
          episodeId: row.episode_id,
          threadId: row.thread_id,
          audienceSetId: row.source_audience_set_id,
          quote: row.quote,
          charStart: row.char_start,
          charEnd: row.char_end,
        });
        byRecord.set(row.id, entry);
      }
      return [...byRecord.values()].map(({ row, sources }) => ({ record: toRecord(row), sources }));
    },

    findPreviousVersion: async (chainId, version) => {
      const row = await trx
        .selectFrom('records')
        .select(RECORD_COLUMNS)
        .where('workspace_id', '=', workspaceId)
        .where('chain_id', '=', chainId)
        .where('version', '<', version)
        .where('retracted_at', 'is', null)
        .orderBy('version', 'desc')
        .limit(1)
        .executeTakeFirst();
      return row === undefined ? null : toRecord(row);
    },

    retractRecord: async (recordId, at) => {
      const result = await trx
        .updateTable('records')
        .set({ retracted_at: at, content: '', embed_text: '', attrs: '{}', embedding: null })
        .where('workspace_id', '=', workspaceId)
        .where('id', '=', recordId)
        .executeTakeFirst();
      expectOneRow(result, 'retractRecord');
      await trx.deleteFrom('record_sources').where('record_id', '=', recordId).execute();
      const unlinked = await trx
        .deleteFrom('record_entities')
        .where('record_id', '=', recordId)
        .returning('entity_id')
        .execute();
      // A name is a word too, so a name only this record mentioned goes with it.
      const gone = await trx
        .selectFrom('entities')
        .select('id')
        .where('workspace_id', '=', workspaceId)
        .where('id', '=', anyOf(unlinked.map((link) => link.entity_id)))
        .where(({ not, exists, selectFrom }) =>
          not(
            exists(
              selectFrom('record_entities as other')
                .select('other.entity_id')
                .whereRef('other.entity_id', '=', 'entities.id'),
            ),
          ),
        )
        .execute();
      const ids = gone.map((entity) => entity.id);
      await handOverDuplicates(ids);
      await trx.deleteFrom('entities').where('id', '=', anyOf(ids)).execute();
    },

    reopenRecord: async (recordId) => {
      const result = await trx
        .updateTable('records')
        .set({ valid_to: null })
        .where('workspace_id', '=', workspaceId)
        .where('id', '=', recordId)
        .executeTakeFirst();
      expectOneRow(result, 'reopenRecord');
    },

    clearSourceQuote: async (recordId, episodeId) => {
      await trx
        .updateTable('record_sources')
        .set({ quote: null })
        .where('record_id', '=', recordId)
        .where('episode_id', '=', episodeId)
        .execute();
    },

    removeRecordSources: async (recordId, episodeIds) => {
      if (episodeIds.length === 0) return;
      // This table has no workspace_id. Row-level security keeps it to this workspace's records.
      await trx
        .deleteFrom('record_sources')
        .where('record_id', '=', recordId)
        .where('episode_id', 'in', episodeIds)
        .execute();
    },
  };
}
