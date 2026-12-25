import type { MemoryRecord, NewDoneVersion, NewRecordSource } from '@eara/core';
import type { SystemTx } from '@eara/core/system-store';
import { sql } from 'kysely';
import { ENTITY_COLUMNS, RECORD_COLUMNS } from '../../common/constants/columns.ts';
import { expectOneRow } from '../../common/errors/database.ts';
import { columnsOf, realIdOf, toEntity, toRecord } from '../../common/utils/rows.ts';
import {
  cosineDistance,
  cosineSimilarity,
  enableIterativeScan,
  halfvec,
} from '../../common/utils/search.ts';
import type { Tx } from '../../database/scope.ts';

// Memories (records): their versions, where each was said, and the links between them.

type RecordMethods = Pick<
  SystemTx,
  | 'findResolutionCandidates'
  | 'nextRecordVersion'
  | 'listLiveVersions'
  | 'listRecordEntities'
  | 'insertRecord'
  | 'insertDoneVersion'
  | 'addRecordSource'
  | 'addEdge'
  | 'closeRecord'
  | 'setRecordAudience'
>;

export function recordMethods(trx: Tx, workspaceId: string): RecordMethods {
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
    findResolutionCandidates: async ({ entityIds, embedding, minSimilarity, limit }) => {
      await enableIterativeScan().execute(trx);
      const nearest = await nearestCurrentRecords(trx, workspaceId, { embedding, limit }).execute();
      const sharingEntity =
        entityIds.length === 0
          ? []
          : await currentRecords(trx, workspaceId)
              .select(cosineSimilarity('r.embedding', embedding).as('similarity'))
              .where((eb) =>
                eb.exists(
                  eb
                    .selectFrom('record_entities as re')
                    .innerJoin('entities as e', 'e.id', 're.entity_id')
                    .select('re.record_id')
                    .whereRef('re.record_id', '=', 'r.id')
                    .where(
                      realIdOf('e'),
                      'in',
                      eb
                        .selectFrom('entities as named')
                        .select(realIdOf('named').as('id'))
                        .where('named.id', 'in', entityIds),
                    ),
                ),
              )
              .execute();

      const byId = new Map<string, Candidate>();
      for (const { similarity, ...row } of nearest) {
        if (similarity >= minSimilarity) byId.set(row.id, { record: toRecord(row), similarity });
      }
      for (const { similarity, ...row } of sharingEntity) {
        byId.set(row.id, { record: toRecord(row), similarity });
      }
      return [...byId.values()]
        .sort(bestFirst)
        .slice(0, limit)
        .map(({ record }) => record);
    },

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
          valid_from: record.validFrom,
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

    closeRecord: (recordId, validTo) =>
      updateRecord(recordId, { valid_to: validTo }, 'closeRecord'),

    setRecordAudience: (recordId, audienceSetId) =>
      updateRecord(recordId, { audience_set_id: audienceSetId }, 'setRecordAudience'),
  };
}

/**
 * The current records closest in meaning to `embedding`. The order and the `retracted_at` check
 * let the vector index records_vec_current answer it. That index also holds closed records and
 * other workspaces' records, so callers turn on iterative scans to still get `limit` rows.
 */
export const nearestCurrentRecords = (
  trx: Tx,
  workspaceId: string,
  { embedding, limit }: { embedding: Float32Array; limit: number },
) =>
  currentRecords(trx, workspaceId)
    .select(cosineSimilarity('r.embedding', embedding).as('similarity'))
    .orderBy(cosineDistance('r.embedding', embedding))
    .limit(limit);

interface Candidate {
  record: MemoryRecord;
  similarity: number;
}

/**
 * The most similar first, then the newest, then by what they say. A save can run again with new
 * ids, and has to show the model the same records in the same order, or it is asked again.
 */
function bestFirst(a: Candidate, b: Candidate): number {
  const bySimilarity = b.similarity - a.similarity;
  if (bySimilarity !== 0) return bySimilarity;
  const byDate = b.record.validFrom.getTime() - a.record.validFrom.getTime();
  if (byDate !== 0) return byDate;
  if (a.record.content === b.record.content) return 0;
  return a.record.content < b.record.content ? -1 : 1;
}

/** Records that are neither closed, nor forgotten, nor replaced by a record from another chain. */
const currentRecords = (trx: Tx, workspaceId: string) =>
  trx
    .selectFrom('records as r')
    .select(columnsOf('r', RECORD_COLUMNS))
    .where('r.workspace_id', '=', workspaceId)
    .where('r.valid_to', 'is', null)
    .where('r.retracted_at', 'is', null)
    .where((eb) =>
      eb.not(
        eb.exists(
          eb
            .selectFrom('record_edges as e')
            .innerJoin('records as s', 's.id', 'e.from_id')
            .select('e.from_id')
            .whereRef('e.to_id', '=', 'r.id')
            .where('e.kind', '=', 'supersedes')
            .where('s.retracted_at', 'is', null),
        ),
      ),
    );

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
          eb.val(done.validFrom).as('valid_from'),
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
