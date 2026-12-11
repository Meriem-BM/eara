import type { MemoryRecord } from '@eara/core';
import type { SystemTx } from '@eara/core/system-store';
import { sql } from 'kysely';
import { expectOneRow, RECORD_COLUMNS, toRecord } from '../mappers.ts';
import type { ScopedTransaction } from '../scope.ts';
import { cosineDistance, cosineSimilarity, enableIterativeScan, halfvec } from '../vectors.ts';

type RecordMethods = Pick<
  SystemTx,
  | 'findResolutionCandidates'
  | 'nextRecordVersion'
  | 'insertRecord'
  | 'addRecordSource'
  | 'addEdge'
  | 'closeRecord'
  | 'insertDoneVersion'
  | 'setRecordAudience'
>;

const currentRecords = (trx: ScopedTransaction, workspaceId: string) =>
  trx
    .selectFrom('records as r')
    .select(RECORD_COLUMNS.map((column) => `r.${column}` as const))
    .where('r.workspace_id', '=', workspaceId)
    .where('r.valid_to', 'is', null)
    .where('r.retracted_at', 'is', null)
    // Replaced through a link by a live record from another chain.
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

/**
 * The `limit` current records nearest to `embedding`. Ordered by distance with
 * `retracted_at IS NULL` so the partial HNSW index records_vec_current can serve it
 * (tests/storage/integration/system-tx.test.ts checks this with EXPLAIN). Callers enable iterative scans.
 */
export const nearestCurrentRecords = (
  trx: ScopedTransaction,
  workspaceId: string,
  embedding: Float32Array,
  limit: number,
) =>
  currentRecords(trx, workspaceId)
    .select(cosineSimilarity('r.embedding', embedding).as('similarity'))
    .orderBy(cosineDistance('r.embedding', embedding))
    .limit(limit);

export function recordMethods(trx: ScopedTransaction, workspaceId: string): RecordMethods {
  return {
    // Two queries, merged: the nearest current records (ordered by distance so the
    // HNSW index serves it), and current records sharing an entity with the candidate.
    // The index also holds closed versions and other workspaces' records, which the
    // filters then drop: iterative scans keep going until `limit` current ones are found.
    findResolutionCandidates: async ({ entityIds, embedding, minSimilarity, limit }) => {
      await enableIterativeScan().execute(trx);
      const nearest = await nearestCurrentRecords(trx, workspaceId, embedding, limit).execute();
      const sharingEntity =
        entityIds.length === 0
          ? []
          : await currentRecords(trx, workspaceId)
              .select(cosineSimilarity('r.embedding', embedding).as('similarity'))
              .where((eb) =>
                eb.exists(
                  eb
                    .selectFrom('record_entities as re')
                    .select('re.record_id')
                    .whereRef('re.record_id', '=', 'r.id')
                    .where('re.entity_id', 'in', entityIds),
                ),
              )
              .execute();

      const byId = new Map<string, { record: MemoryRecord; similarity: number }>();
      for (const { similarity, ...row } of nearest) {
        if (similarity >= minSimilarity) byId.set(row.id, { record: toRecord(row), similarity });
      }
      for (const { similarity, ...row } of sharingEntity) {
        byId.set(row.id, { record: toRecord(row), similarity });
      }
      return [...byId.values()]
        .sort((a, b) => b.similarity - a.similarity)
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
      await trx
        .insertInto('record_sources')
        .values({
          record_id: record.id,
          episode_id: record.source.episodeId,
          quote: record.source.quote,
          char_start: record.source.charStart,
          char_end: record.source.charEnd,
        })
        .execute();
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

    addRecordSource: async (recordId, source) => {
      await trx
        .insertInto('record_sources')
        .values({
          record_id: recordId,
          episode_id: source.episodeId,
          quote: source.quote,
          char_start: source.charStart,
          char_end: source.charEnd,
        })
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

    closeRecord: async (recordId, validTo) => {
      const result = await trx
        .updateTable('records')
        .set({ valid_to: validTo })
        .where('workspace_id', '=', workspaceId)
        .where('id', '=', recordId)
        .executeTakeFirst();
      expectOneRow(result, 'closeRecord');
    },

    insertDoneVersion: async ({
      targetId,
      id,
      version,
      audienceSetId,
      validFrom,
      recordedAt,
      extractor,
      source,
    }) => {
      // Copied in SQL so the embedding and entity links stay exactly the target's.
      const inserted = await trx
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
              eb.val(id).as('id'),
              'workspace_id',
              'kind',
              'content',
              'attrs',
              'asserted_by',
              'held_by',
              sql<'done'>`'done'::commitment_state`.as('commitment_state'),
              eb.val(audienceSetId).as('audience_set_id'),
              'chain_id',
              eb.val(version).as('version'),
              eb.val(validFrom).as('valid_from'),
              eb.val(recordedAt).as('recorded_at'),
              'confidence',
              eb.val(extractor).as('extractor'),
              'embed_text',
              'embedding',
            ])
            .where('workspace_id', '=', workspaceId)
            .where('id', '=', targetId)
            .where('kind', '=', 'commitment'),
        )
        .returning(RECORD_COLUMNS)
        .executeTakeFirst();
      if (inserted === undefined) throw new Error('insertDoneVersion: target is not a commitment');
      await trx
        .insertInto('record_sources')
        .values({
          record_id: id,
          episode_id: source.episodeId,
          quote: source.quote,
          char_start: source.charStart,
          char_end: source.charEnd,
        })
        .execute();
      await trx
        .insertInto('record_entities')
        .columns(['record_id', 'entity_id'])
        .expression(
          trx
            .selectFrom('record_entities')
            .select((eb) => [eb.val(id).as('record_id'), 'entity_id'])
            .where('record_id', '=', targetId),
        )
        .execute();
      return toRecord(inserted);
    },

    setRecordAudience: async (recordId, audienceSetId) => {
      const result = await trx
        .updateTable('records')
        .set({ audience_set_id: audienceSetId })
        .where('workspace_id', '=', workspaceId)
        .where('id', '=', recordId)
        .executeTakeFirst();
      expectOneRow(result, 'setRecordAudience');
    },
  };
}
