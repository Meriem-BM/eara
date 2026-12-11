import { sql } from 'kysely';
import { toSql } from 'pgvector/kysely';

/** A halfvec(768) parameter. The explicit cast lets Postgres pick the halfvec operators and indexes. */
export const halfvec = (vector: Float32Array) => sql<string>`${toSql(Array.from(vector))}::halfvec`;

/** Cosine similarity (1 - cosine distance), matching the in-memory fake. */
export const cosineSimilarity = (column: string, vector: Float32Array) =>
  sql<number>`1 - (${sql.ref(column)} <=> ${halfvec(vector)})`;

/** Cosine distance, for ORDER BY so the HNSW index can serve the query. */
export const cosineDistance = (column: string, vector: Float32Array) =>
  sql<number>`${sql.ref(column)} <=> ${halfvec(vector)}`;

/**
 * RLS filters rows after the HNSW index returns its candidates (ef_search, 40 by
 * default), so an asker who can see little would get too few results. Iterative
 * scans (pgvector 0.8) keep fetching until LIMIT rows pass the filters. Relaxed
 * order may return rows slightly out of order; callers re-sort by similarity.
 * Transaction-local, like the scope settings.
 */
export const enableIterativeScan = () =>
  sql`SELECT set_config('hnsw.iterative_scan', 'relaxed_order', true)`;
