import type { MemoryRecord } from '@eara/core';
import type { RecordWriting } from '@eara/core/system-store';
import { RECORD_COLUMNS } from '../../common/constants/columns.ts';
import { columnsOf, realIdOf, toRecord } from '../../common/utils/rows.ts';
import {
  cosineDistance,
  cosineSimilarity,
  enableIterativeScan,
} from '../../common/utils/search.ts';
import type { Tx } from '../../database/scope.ts';

// The records a new one could repeat, replace or contradict.

type CandidateQuery = Parameters<RecordWriting['findResolutionCandidates']>[0];

/** Current records close in meaning, or about the same people, projects or companies. */
export async function findCandidates(
  trx: Tx,
  workspaceId: string,
  { entityIds, embedding, minSimilarity, limit }: CandidateQuery,
): Promise<MemoryRecord[]> {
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
  const byDate = b.record.saidAt.getTime() - a.record.saidAt.getTime();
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
