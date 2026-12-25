import type { ScopedTx } from '@eara/core';
import { sql } from 'kysely';
import { EPISODE_COLUMNS, RECORD_COLUMNS } from '../../common/constants/columns.ts';
import { toEpisode, toRecord } from '../../common/utils/rows.ts';
import type { Tx } from '../../database/scope.ts';

// What a person gets back in their export. Never more than they can see.

type PersonalMethods = Pick<ScopedTx, 'listOnlyMine' | 'listSharedEpisodesISpokeIn'>;

export function personalMethods(trx: Tx, workspaceId: string, personId: string): PersonalMethods {
  /** The audiences this person is alone in. Contacts can't sign in, so they don't count. */
  const mine = () =>
    trx
      .selectFrom('audience_set_members')
      .select('set_id')
      .where('workspace_id', '=', workspaceId)
      .where('person_id', '=', personId)
      .where(sql<boolean>`app_only_mine(set_id)`);

  const liveEpisodes = () =>
    trx
      .selectFrom('episodes')
      .select(EPISODE_COLUMNS)
      .where('workspace_id', '=', workspaceId)
      .where('deleted_at', 'is', null)
      .orderBy('occurred_at')
      .orderBy('id');

  return {
    listOnlyMine: async () => {
      const records = await trx
        .selectFrom('records')
        .select(RECORD_COLUMNS)
        .where('workspace_id', '=', workspaceId)
        .where('retracted_at', 'is', null)
        .where('audience_set_id', 'in', mine())
        .orderBy('valid_from')
        .orderBy('id')
        .execute();
      const episodes = await liveEpisodes().where('audience_set_id', 'in', mine()).execute();
      return { records: records.map(toRecord), episodes: episodes.map(toEpisode) };
    },

    listSharedEpisodesISpokeIn: async () => {
      const spoken = JSON.stringify({ turns: [{ personId }] });
      const rows = await liveEpisodes()
        .where('audience_set_id', 'not in', mine())
        .where(sql<boolean>`meta @> ${spoken}::jsonb`)
        .execute();
      return rows.map(toEpisode);
    },
  };
}
