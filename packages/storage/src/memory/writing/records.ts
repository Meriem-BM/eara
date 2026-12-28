import type { NewDoneVersion, NewRecordSource } from '@eara/core';
import type { RecordWriting } from '@eara/core/system-store';
import { sql } from 'kysely';
import { ENTITY_COLUMNS, RECORD_COLUMNS } from '../../common/constants/columns.ts';
import { expectOneRow } from '../../common/errors/database.ts';
import { columnsOf, toEntity, toRecord } from '../../common/utils/rows.ts';
import { halfvec } from '../../common/utils/search.ts';
import type { Tx } from '../../database/scope.ts';
import { findCandidates } from './candidates.ts';

// Memories (records): their versions, where each was said, and the links between them.

export function recordMethods(trx: Tx, workspaceId: string): RecordWriting {
  const updateRecord = async (
    recordId: string,
    change: { valid_to: Date } | { audience_set_id: string },
    what: string,
  ) => {
    const result = await trx
      .updateTable('records')
      .set(change)
      .where('workspace_id', '=', workspaceId)
      .where('id', '=', recordId)
      .executeTakeFirst();
    expectOneRow(result, what);
  };

  return {
    findResolutionCandidates: (query) => findCandidates(trx, workspaceId, query),

    nextRecordVersion: async (chainId) => {
      const latest = await trx
        .selectFrom('records')
        .select('version')
        .where('workspace_id', '=', workspaceId)
        .where('chain_id', '=', chainId)
        .orderBy('version', 'desc')
        .limit(1)
        .executeTakeFirst();
      return (latest?.version ?? 0) + 1;
    },

    listLiveVersions: async (chainId) => {
      const rows = await trx
        .selectFrom('records')
        .select(RECORD_COLUMNS)
        .where('workspace_id', '=', workspaceId)
        .where('chain_id', '=', chainId)
        .where('retracted_at', 'is', null)
        .orderBy('version')
        .execute();
      return rows.map(toRecord);
    },

    findFulfilledBy: async (recordId) => {
      const row = await trx
        .selectFrom('records as r')
        .innerJoin('record_edges as e', 'e.to_id', 'r.id')
        .select(columnsOf('r', RECORD_COLUMNS))
        .where('r.workspace_id', '=', workspaceId)
        .where('e.from_id', '=', recordId)
        .where('e.kind', '=', 'fulfills')
        .where('r.commitment_state', '=', 'done')
        .where('r.retracted_at', 'is', null)
        .limit(1)
        .executeTakeFirst();
      return row === undefined ? null : toRecord(row);
    },

    listRecordEntities: async (recordId) => {
      const rows = await trx
        .selectFrom('entities as e')
        .innerJoin('record_entities as link', 'link.entity_id', 'e.id')
        .select(columnsOf('e', ENTITY_COLUMNS))
        .where('e.workspace_id', '=', workspaceId)
        .where('link.record_id', '=', recordId)
        .orderBy('e.id')
        .execute();
      return rows.map(toEntity);
    },

    insertRecord: async (record) => {
      const row = await trx
        .insertInto('records')
        .values({
          id: record.id,
          workspace_id: workspaceId,
          kind: record.kind,
          content: record.content,
          attrs: JSON.stringify(record.attrs),
          asserted_by: record.assertedBy,
          held_by: record.heldBy,
          commitment_state: record.commitmentState,
          audience_set_id: record.audienceSetId,
          chain_id: record.chainId,
          version: record.version,
          valid_from: record.saidAt,
          recorded_at: record.recordedAt,
          confidence: record.confidence,
          extractor: record.extractor,
          embed_text: record.embedText,
          embedding: halfvec(record.embedding),
        })
        .returning(RECORD_COLUMNS)
        .executeTakeFirstOrThrow();
      await insertSource(trx, record.id, record.source).execute();
      if (record.entityIds.length > 0) {
        await trx
          .insertInto('record_entities')
          .values(
            record.entityIds.map((entityId) => ({ record_id: record.id, entity_id: entityId })),
          )
          .execute();
      }
      return toRecord(row);
    },

    insertDoneVersion: async (done) => {
      const row = await copyAsDone(trx, workspaceId, done).executeTakeFirst();
      if (row === undefined) throw new Error('insertDoneVersion: target is not a commitment');
      await insertSource(trx, done.id, done.source).execute();
      await trx
        .insertInto('record_entities')
        .columns(['record_id', 'entity_id'])
        .expression(
          trx
            .selectFrom('record_entities')
            .select((eb) => [eb.val(done.id).as('record_id'), 'entity_id'])
            .where('record_id', '=', done.targetId),
        )
        .execute();
      return toRecord(row);
    },

    addRecordSource: async (recordId, source) => {
      await insertSource(trx, recordId, source)
        .onConflict((conflict) => conflict.columns(['record_id', 'episode_id']).doNothing())
        .execute();
    },

    addEdge: async (edge) => {
      await trx
        .insertInto('record_edges')
        .values({
          from_id: edge.fromId,
          to_id: edge.toId,
          kind: edge.kind,
          created_by: edge.createdBy,
          confidence: edge.confidence,
          recorded_at: edge.recordedAt,
        })
        .onConflict((conflict) => conflict.columns(['from_id', 'to_id', 'kind']).doNothing())
        .execute();
    },

    closeRecord: (recordId, closedAt) =>
      updateRecord(recordId, { valid_to: closedAt }, 'closeRecord'),

    setRecordAudience: (recordId, audienceSetId) =>
      updateRecord(recordId, { audience_set_id: audienceSetId }, 'setRecordAudience'),
  };
}

const insertSource = (trx: Tx, recordId: string, source: NewRecordSource) =>
  trx.insertInto('record_sources').values({
    record_id: recordId,
    episode_id: source.episodeId,
    quote: source.quote,
    char_start: source.charStart,
    char_end: source.charEnd,
  });

/** Copies a commitment into a new version that is done. In SQL, so the embedding stays the same. */
const copyAsDone = (trx: Tx, workspaceId: string, done: NewDoneVersion) =>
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
