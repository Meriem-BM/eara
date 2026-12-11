import type { AsOf, ScopedTx } from '@eara/core';
import { EPISODE_COLUMNS, toEpisode } from '../mappers.ts';
import type { ScopedTransaction } from '../scope.ts';
import { matchesText, textRank } from '../text-search.ts';
import { cosineDistance, cosineSimilarity, enableIterativeScan } from '../vectors.ts';

type EpisodeMethods = Pick<ScopedTx, 'searchEpisodesByVector' | 'searchEpisodesByText'>;

/**
 * Visible episodes (RLS) that weren't deleted, and with `asOf`, that happened by
 * then. `deleted_at IS NULL` is repeated from the policy so the partial HNSW index
 * on episodes can serve the vector search.
 */
const liveEpisodes = (trx: ScopedTransaction, workspaceId: string, asOf: AsOf) => {
  const query = trx
    .selectFrom('episodes as e')
    .select(EPISODE_COLUMNS.map((column) => `e.${column}` as const))
    .where('e.workspace_id', '=', workspaceId)
    .where('e.deleted_at', 'is', null);
  return asOf === null ? query : query.where('e.occurred_at', '<=', asOf);
};

export const nearestEpisodesFor = (
  trx: ScopedTransaction,
  workspaceId: string,
  embedding: Float32Array,
  asOf: AsOf,
  limit: number,
) =>
  liveEpisodes(trx, workspaceId, asOf)
    .select(cosineSimilarity('e.embedding', embedding).as('similarity'))
    .orderBy(cosineDistance('e.embedding', embedding))
    .limit(limit);

const textMatchingEpisodesFor = (
  trx: ScopedTransaction,
  workspaceId: string,
  text: string,
  asOf: AsOf,
  limit: number,
) =>
  liveEpisodes(trx, workspaceId, asOf)
    .where(matchesText('e.tsv', text))
    .orderBy(textRank('e.tsv', text), 'desc')
    .orderBy('e.id')
    .limit(limit);

export function episodeMethods(trx: ScopedTransaction, workspaceId: string): EpisodeMethods {
  return {
    searchEpisodesByVector: async ({ embedding, asOf, limit }) => {
      await enableIterativeScan().execute(trx);
      const rows = await nearestEpisodesFor(trx, workspaceId, embedding, asOf, limit).execute();
      return rows
        .map(({ similarity, ...row }) => ({ episode: toEpisode(row), similarity }))
        .sort((a, b) => b.similarity - a.similarity);
    },

    searchEpisodesByText: async ({ text, asOf, limit }) => {
      if (text.trim() === '') return [];
      const rows = await textMatchingEpisodesFor(trx, workspaceId, text, asOf, limit).execute();
      return rows.map(toEpisode);
    },
  };
}
