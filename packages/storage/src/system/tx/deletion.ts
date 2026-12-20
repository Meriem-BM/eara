import type { SourceLocation } from '@eara/core';
import type { SystemTx } from '@eara/core/system-store';
import { sql } from 'kysely';
import { expectOneRow, RECORD_COLUMNS, toRecord } from '../../common/rows.ts';
import type { Tx } from '../../connection/scope.ts';

type DeletionMethods = Pick<
  SystemTx,
  | 'listRecordsSourcedFromThread'
  | 'retractRecord'
  | 'removeRecordSources'
  | 'findPreviousVersion'
  | 'reopenRecord'
  | 'expireAgentRuns'
>;

export function deletionMethods(trx: Tx, workspaceId: string): DeletionMethods {
  return {
    listRecordsSourcedFromThread: async (threadId) => {
      const touched = trx
        .selectFrom('record_sources as s')
        .innerJoin('episodes as e', 'e.id', 's.episode_id')
        .select('s.record_id')
        .where('e.workspace_id', '=', workspaceId)
        .where('e.thread_id', '=', threadId);
      const rows = await trx
        .selectFrom('records as r')
        .innerJoin('record_sources as s', 's.record_id', 'r.id')
        .innerJoin('episodes as e', 'e.id', 's.episode_id')
        .select(RECORD_COLUMNS.map((column) => `r.${column}` as const))
        .select(['s.episode_id', 'e.thread_id', 'e.audience_set_id as source_audience_set_id'])
        .where('r.workspace_id', '=', workspaceId)
        .where('r.id', 'in', touched)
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
        });
        byRecord.set(row.id, entry);
      }
      return [...byRecord.values()].map(
        ({ row: { episode_id, thread_id, source_audience_set_id, ...record }, sources }) => ({
          record: toRecord(record),
          sources,
        }),
      );
    },

    retractRecord: async (recordId, at) => {
      const result = await trx
        .updateTable('records')
        .set({ retracted_at: at })
        .where('workspace_id', '=', workspaceId)
        .where('id', '=', recordId)
        .executeTakeFirst();
      expectOneRow(result, 'retractRecord');
    },

    removeRecordSources: async (recordId, episodeIds) => {
      if (episodeIds.length === 0) return;
      // record_sources has no workspace_id; the memory_worker policy limits it
      // to records in this workspace.
      await trx
        .deleteFrom('record_sources')
        .where('record_id', '=', recordId)
        .where('episode_id', 'in', episodeIds)
        .execute();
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

    reopenRecord: async (recordId) => {
      const result = await trx
        .updateTable('records')
        .set({ valid_to: null })
        .where('workspace_id', '=', workspaceId)
        .where('id', '=', recordId)
        .executeTakeFirst();
      expectOneRow(result, 'reopenRecord');
    },

    expireAgentRuns: async () => {
      const { rows } = await sql<{
        expired: number;
      }>`SELECT app_expire_agent_runs(${workspaceId}, now()) AS expired`.execute(trx);
      return rows[0]?.expired ?? 0;
    },
  };
}
