import type { RecordsBy, SourceLocation } from '@eara/core';
import type { SystemTx } from '@eara/core/system-store';
import { sql } from 'kysely';
import { EPISODE_COLUMNS, RECORD_COLUMNS } from '../../common/constants/columns.ts';
import { expectOneRow } from '../../common/errors/database.ts';
import { columnsOf, realIdOf, toEpisode, toRecord } from '../../common/utils/rows.ts';
import { halfvec } from '../../common/utils/search.ts';
import type { Tx } from '../../database/scope.ts';

// Forgetting: the rows stay so links to them still work, but their words are gone for good.

type ErasingMethods = Pick<
  SystemTx,
  | 'listRecordsWithSources'
  | 'findPreviousVersion'
  | 'retractRecord'
  | 'reopenRecord'
  | 'clearSourceQuote'
  | 'removeRecordSources'
  | 'findEpisodes'
  | 'findEpisodesOnlySeenBy'
  | 'rewriteEpisode'
  | 'eraseEpisodes'
  | 'expireEpisodes'
  | 'eraseThreadTitle'
>;

export function erasingMethods(trx: Tx, workspaceId: string): ErasingMethods {
  const liveEpisodes = () =>
    trx
      .selectFrom('episodes')
      .select(EPISODE_COLUMNS)
      .where('workspace_id', '=', workspaceId)
      .where('deleted_at', 'is', null)
      .orderBy('id');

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

  /** Removes the words, and everything worked out from them. */
  const erasing = (at: Date) =>
    trx
      .updateTable('episodes')
      .set({
        deleted_at: at,
        content: '',
        meta: '{}',
        embedding: null,
        // The hash of a few words can be guessed, so the id takes its place.
        content_hash: sql<string>`id::text`,
      })
      .where('workspace_id', '=', workspaceId)
      .where('deleted_at', 'is', null);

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

    findEpisodes: async (episodeIds) => {
      const rows = await liveEpisodes().where('id', '=', anyOf(episodeIds)).execute();
      return rows.map(toEpisode);
    },

    findEpisodesOnlySeenBy: async (personId, words) => {
      const theirsAlone = trx
        .selectFrom('audience_set_members as m')
        .innerJoin('people as p', 'p.id', 'm.person_id')
        .select('m.set_id')
        .where('m.workspace_id', '=', workspaceId)
        .groupBy('m.set_id')
        .having(sql<boolean>`bool_and(${realIdOf('p')} = ${personId})`);
      const rows = await liveEpisodes()
        .where('audience_set_id', 'in', theirsAlone)
        .where(sql<boolean>`position(${words} in content) > 0`)
        .execute();
      return rows.map(toEpisode);
    },

    rewriteEpisode: async ({ id, content, contentHash, embedding }) => {
      const result = await trx
        .updateTable('episodes')
        .set({ content, content_hash: contentHash, embedding: halfvec(embedding) })
        .where('workspace_id', '=', workspaceId)
        .where('id', '=', id)
        .executeTakeFirst();
      expectOneRow(result, 'rewriteEpisode');
    },

    eraseEpisodes: async (which, at) => {
      const erased = erasing(at).returning('id');
      const chosen = () => {
        if ('threadId' in which) return erased.where('thread_id', '=', which.threadId);
        if ('audienceSetIds' in which) {
          return erased.where('audience_set_id', '=', anyOf(which.audienceSetIds));
        }
        return erased.where('id', '=', anyOf(which.episodeIds));
      };
      return (await chosen().execute()).map((row) => row.id);
    },

    expireEpisodes: async (before, at, limit) => {
      const oldest = trx
        .selectFrom('episodes')
        .select('id')
        .where('workspace_id', '=', workspaceId)
        .where('deleted_at', 'is', null)
        .where('ingested_at', '<', before)
        .orderBy('ingested_at')
        .limit(limit);
      const expired = await erasing(at)
        .where('id', 'in', oldest)
        .returning(['id', 'thread_id'])
        .execute();
      if (expired.length === 0) return { episodes: 0, emptied: [] };
      await trx
        .updateTable('record_sources')
        .set({ quote: null })
        .where('episode_id', '=', anyOf(expired.map((episode) => episode.id)))
        .execute();
      const emptied = await trx
        .selectFrom('threads as t')
        .select('t.id')
        .where('t.workspace_id', '=', workspaceId)
        .where('t.id', '=', anyOf(expired.map((episode) => episode.thread_id)))
        .where(({ not, exists, selectFrom }) =>
          not(
            exists(
              selectFrom('episodes as e')
                .select('e.id')
                .whereRef('e.thread_id', '=', 't.id')
                .where('e.deleted_at', 'is', null),
            ),
          ),
        )
        .execute();
      return { episodes: expired.length, emptied: emptied.map((thread) => thread.id) };
    },

    eraseThreadTitle: async (threadId) => {
      await trx
        .updateTable('threads')
        .set({ title: null })
        .where('workspace_id', '=', workspaceId)
        .where('id', '=', threadId)
        .execute();
    },
  };
}

/** Matches one of these ids. An empty list matches nothing. */
const anyOf = (ids: readonly string[]) => sql<string>`ANY(${[...ids]}::uuid[])`;
