import type { SystemTx } from '@eara/core/system-store';
import { EPISODE_COLUMNS, THREAD_COLUMNS } from '../../common/constants/columns.ts';
import { toEpisode, toThread } from '../../common/utils/rows.ts';
import { halfvec } from '../../common/utils/search.ts';
import type { Tx } from '../../database/scope.ts';

// Conversations (threads), and what was said in them (episodes).

type ThreadMethods = Pick<
  SystemTx,
  | 'findThread'
  | 'findThreadByExternalId'
  | 'listCompanyThreads'
  | 'listThreadIdsSeenBy'
  | 'insertThread'
  | 'setThreadAudience'
  | 'findLastEpisode'
  | 'listThreadEpisodes'
  | 'insertEpisodes'
  | 'setEpisodeAudience'
>;

export function threadMethods(trx: Tx, workspaceId: string): ThreadMethods {
  return {
    findThread: async (threadId) => {
      const row = await trx
        .selectFrom('threads')
        .select(THREAD_COLUMNS)
        .where('workspace_id', '=', workspaceId)
        .where('id', '=', threadId)
        .executeTakeFirst();
      return row === undefined ? null : toThread(row);
    },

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

    listCompanyThreads: async () => {
      const rows = await trx
        .selectFrom('threads')
        .select(THREAD_COLUMNS)
        .where('workspace_id', '=', workspaceId)
        .where('shared_with_company', '=', true)
        .orderBy('id')
        .execute();
      return rows.map(toThread);
    },

    listThreadIdsSeenBy: async (audienceSetIds) => {
      if (audienceSetIds.length === 0) return [];
      const rows = await trx
        .selectFrom('threads')
        .select('id')
        .where('workspace_id', '=', workspaceId)
        .where('audience_set_id', 'in', [...audienceSetIds])
        .execute();
      return rows.map((row) => row.id);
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
          shared_with_company: thread.sharedWithCompany,
        })
        .returning(THREAD_COLUMNS)
        .executeTakeFirstOrThrow();
      return toThread(row);
    },

    setThreadAudience: async (threadId, audienceSetId) => {
      await trx
        .updateTable('threads')
        .set({ audience_set_id: audienceSetId })
        .where('workspace_id', '=', workspaceId)
        .where('id', '=', threadId)
        .execute();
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

    listThreadEpisodes: async (threadId) => {
      const rows = await trx
        .selectFrom('episodes')
        .select(['id', 'audience_set_id'])
        .where('workspace_id', '=', workspaceId)
        .where('thread_id', '=', threadId)
        .orderBy('id')
        .execute();
      return rows.map((row) => ({ id: row.id, audienceSetId: row.audience_set_id }));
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

    setEpisodeAudience: async (episodeId, audienceSetId) => {
      await trx
        .updateTable('episodes')
        .set({ audience_set_id: audienceSetId })
        .where('workspace_id', '=', workspaceId)
        .where('id', '=', episodeId)
        .execute();
    },
  };
}
