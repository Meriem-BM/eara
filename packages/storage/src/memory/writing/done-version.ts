import type { NewDoneVersion } from '@eara/core';
import { sql } from 'kysely';
import { RECORD_COLUMNS } from '../../common/constants/columns.ts';
import type { Tx } from '../../database/scope.ts';

/** Copies a commitment into a new version that is done. In SQL, so the embedding stays the same. */
export const copyAsDone = (trx: Tx, workspaceId: string, done: NewDoneVersion) =>
  trx
    .insertInto('records')
    .columns([
      'id',
      'workspace_id',
      'kind',
      'content',
      'attrs',
      'asserted_by',
      'held_by',
      'commitment_state',
      'audience_set_id',
      'chain_id',
      'version',
      'valid_from',
      'recorded_at',
      'confidence',
      'extractor',
      'embed_text',
      'embedding',
    ])
    .expression(
      trx
        .selectFrom('records')
        .select((eb) => [
          eb.val(done.id).as('id'),
          'workspace_id',
          'kind',
          'content',
          'attrs',
          'asserted_by',
          'held_by',
          sql<'done'>`'done'::commitment_state`.as('commitment_state'),
          eb.val(done.audienceSetId).as('audience_set_id'),
          'chain_id',
          eb.val(done.version).as('version'),
          eb.val(done.saidAt).as('valid_from'),
          eb.val(done.recordedAt).as('recorded_at'),
          'confidence',
          eb.val(done.extractor).as('extractor'),
          'embed_text',
          'embedding',
        ])
        .where('workspace_id', '=', workspaceId)
        .where('id', '=', done.targetId)
        .where('kind', '=', 'commitment'),
    )
    .returning(RECORD_COLUMNS);
