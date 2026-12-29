import type { ErasingWriting } from '@eara/core/system-store';
import { sql } from 'kysely';
import { EPISODE_COLUMNS } from '../../common/constants/columns.ts';
import { expectOneRow } from '../../common/errors/database.ts';
import { anyOf } from '../../common/utils/ids.ts';
import { realIdOf, toEpisode } from '../../common/utils/rows.ts';
import { halfvec } from '../../common/utils/search.ts';
import type { Tx } from '../../database/scope.ts';

// Forgetting the conversations that memories came from.

type EpisodeErasing = Pick<
  ErasingWriting,
  | 'findEpisodes'
  | 'findEpisodesOnlySeenBy'
  | 'rewriteEpisode'
  | 'eraseEpisodes'
  | 'expireEpisodes'
  | 'eraseThreadTitle'
>;

export function episodeErasingMethods(trx: Tx, workspaceId: string): EpisodeErasing {
  const liveEpisodes = () =>
    trx
      .selectFrom('episodes')
      .select(EPISODE_COLUMNS)
      .where('workspace_id', '=', workspaceId)
      .where('deleted_at', 'is', null)
      .orderBy('id');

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

  return {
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
