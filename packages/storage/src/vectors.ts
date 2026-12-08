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
