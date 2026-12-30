import type { ConversationReading, SearchFilter, VectorQuery } from '@eara/core';
import { EPISODE_COLUMNS, THREAD_COLUMNS } from '../../common/constants/columns.ts';
import { columnsOf, toEpisode, toThread } from '../../common/utils/rows.ts';
import {
  cosineDistance,
  cosineSimilarity,
  enableIterativeScan,
  matchesText,
  textRank,
} from '../../common/utils/search.ts';
import type { Tx } from '../../database/scope.ts';

// Conversations (threads) the person was part of, and what was said in them (episodes).

export function conversationMethods(trx: Tx, workspaceId: string): ConversationReading {
  const threads = () =>
    trx.selectFrom('threads').select(THREAD_COLUMNS).where('workspace_id', '=', workspaceId);

  return {
    findVisibleThread: async (threadId) => {
      const row = await threads().where('id', '=', threadId).executeTakeFirst();
      return row === undefined ? null : toThread(row);
    },

    listVisibleThreads: async (threadIds) => {
      if (threadIds.length === 0) return [];
      const rows = await threads()
        .where('id', 'in', [...threadIds])
        .execute();
      return rows.map(toThread);
    },

    searchEpisodesByVector: async (query) => {
      await enableIterativeScan().execute(trx);
      const rows = await nearestEpisodes(trx, workspaceId, query).execute();
      return rows
        .map(({ similarity, ...row }) => ({ episode: toEpisode(row), similarity }))
        .sort((a, b) => b.similarity - a.similarity);
    },

    searchEpisodesByText: async ({ text, limit, ...within }) => {
      if (text.trim() === '') return [];
      const rows = await episodes(trx, workspaceId, within)
        .where(matchesText('e.tsv', text))
        .orderBy(textRank('e.tsv', text), 'desc')
        .orderBy('e.id')
        .limit(limit)
        .execute();
      return rows.map(toEpisode);
    },

    getEpisodes: async (episodeIds) => {
      if (episodeIds.length === 0) return [];
      const rows = await episodes(trx, workspaceId, { asOf: null })
        .where('e.id', 'in', [...episodeIds])
        .execute();
      return rows.map(toEpisode);
    },

    listEpisodesOf: async (threadId) => {
      const rows = await episodes(trx, workspaceId, { asOf: null })
        .where('e.thread_id', '=', threadId)
        .orderBy('e.occurred_at')
        .orderBy('e.start_ms')
        .execute();
      return rows.map(toEpisode);
    },
  };
}

/** The episodes closest in meaning. Their order lets the vector index answer it. */
export const nearestEpisodes = (
  trx: Tx,
  workspaceId: string,
  { embedding, limit, ...within }: VectorQuery,
) =>
  episodes(trx, workspaceId, within)
    .select(cosineSimilarity('e.embedding', embedding).as('similarity'))
    .orderBy(cosineDistance('e.embedding', embedding))
    .limit(limit);

/**
 * Episodes the person can see, as far as the filter lets them in. Row-level security already hides
 * deleted ones. We ask again so Postgres can use the vector index, which leaves them out.
 */
function episodes(
  trx: Tx,
  workspaceId: string,
  { asOf, only }: { asOf: Date | null; only?: SearchFilter },
) {
  let query = trx
    .selectFrom('episodes as e')
    .select(columnsOf('e', EPISODE_COLUMNS))
    .where('e.workspace_id', '=', workspaceId)
    .where('e.deleted_at', 'is', null);
  if (asOf !== null) query = query.where('e.occurred_at', '<=', asOf);
  if (only?.from) query = query.where('e.occurred_at', '>=', only.from);
  if (only?.to) query = query.where('e.occurred_at', '<=', only.to);
  return query;
}
