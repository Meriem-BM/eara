import type { SystemTx } from '@eara/core/system-store';
import { EPISODE_COLUMNS, THREAD_COLUMNS, toEpisode, toThread } from '../../common/rows.ts';
import { halfvec } from '../../common/vectors.ts';
import type { Tx } from '../../connection/scope.ts';

type ThreadMethods = Pick<
  SystemTx,
  | 'findThreadByExternalId'
  | 'findThread'
  | 'insertThread'
  | 'insertEpisodes'
  | 'softDeleteThreadEpisodes'
  | 'findLastEpisode'
  | 'setThreadAudience'
>;

export function threadMethods(trx: Tx, workspaceId: string): ThreadMethods {
  return {
    findThreadByExternalId: async (channel, externalId) => {
      const row = await trx
        .selectFrom('threads')
        .select(THREAD_COLUMNS)
        .where('workspace_id', '=', workspaceId)
        .where('channel', '=', channel)
        .where('external_id', '=', externalId)
        .executeTakeFirst();
      return row === undefined ? null : toThread(row);
    },

    findThread: async (threadId) => {
      const row = await trx
        .selectFrom('threads')
        .select(THREAD_COLUMNS)
        .where('workspace_id', '=', workspaceId)
        .where('id', '=', threadId)
        .executeTakeFirst();
      return row === undefined ? null : toThread(row);
    },

    insertThread: async (thread) => {
      const row = await trx
        .insertInto('threads')
        .values({
          id: thread.id,
          workspace_id: workspaceId,
          channel: thread.channel,
          external_id: thread.externalId,
          title: thread.title,
          series_key: thread.seriesKey,
          started_at: thread.startedAt,
          audience_set_id: thread.audienceSetId,
        })
        .returning(THREAD_COLUMNS)
        .executeTakeFirstOrThrow();
      return toThread(row);
    },

    findLastEpisode: async (threadId) => {
      const row = await trx
        .selectFrom('episodes')
        .select(EPISODE_COLUMNS)
        .where('workspace_id', '=', workspaceId)
        .where('thread_id', '=', threadId)
        .where('deleted_at', 'is', null)
        .orderBy('occurred_at', 'desc')
        .orderBy('id', 'desc')
        .limit(1)
        .executeTakeFirst();
      return row === undefined ? null : toEpisode(row);
    },

    setThreadAudience: async (threadId, audienceSetId) => {
      await trx
        .updateTable('threads')
        .set({ audience_set_id: audienceSetId })
        .where('workspace_id', '=', workspaceId)
        .where('id', '=', threadId)
        .execute();
    },

    insertEpisodes: async (episodes) => {
      if (episodes.length === 0) return [];
      const rows = await trx
        .insertInto('episodes')
        .values(
          episodes.map((episode) => ({
            id: episode.id,
            workspace_id: workspaceId,
            thread_id: episode.threadId,
            channel: episode.channel,
            author_id: episode.authorId,
            audience_set_id: episode.audienceSetId,
            occurred_at: episode.occurredAt,
            ingested_at: episode.ingestedAt,
            content: episode.content,
            content_hash: episode.contentHash,
            start_ms: episode.startMs,
            end_ms: episode.endMs,
            meta: JSON.stringify(episode.meta),
            embedding: halfvec(episode.embedding),
          })),
        )
        .returning(EPISODE_COLUMNS)
        .execute();
      return rows.map(toEpisode);
    },

    softDeleteThreadEpisodes: async (threadId, at) => {
      const result = await trx
        .updateTable('episodes')
        .set({ deleted_at: at })
        .where('workspace_id', '=', workspaceId)
        .where('thread_id', '=', threadId)
        .where('deleted_at', 'is', null)
        .executeTakeFirst();
      return Number(result.numUpdatedRows);
    },
  };
}
