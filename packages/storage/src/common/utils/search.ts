import { sql } from 'kysely';
import { toSql } from 'pgvector/kysely';

// ---- by words ------------------------------------------------------------

// Known limit: for app_user, Postgres applies row-level security before a text match, so the text
// indexes can't help and it reads every row the person can see. That is fine at today's size.

export const matchesText = (column: string, text: string) =>
  sql<boolean>`${sql.ref(column)} @@ ${anyWordQuery(text)}`;

export const textRank = (column: string, text: string) =>
  sql<number>`ts_rank_cd(${sql.ref(column)}, ${anyWordQuery(text)})`;

/**
 * Matches any of the words in `text`. Postgres would want all of them, which a search with
 * several keywords rarely gets, so we swap its `&` for `|`. Rows with more of the words rank
 * higher. Punctuation means nothing here: a dash is not a "without".
 */
const anyWordQuery = (text: string) =>
  sql<string>`replace(plainto_tsquery('simple', ${text})::text, ' & ', ' | ')::tsquery`;

// ---- by meaning ----------------------------------------------------------

/** A vector as a query parameter. The cast lets Postgres use the vector indexes. */
export const halfvec = (vector: Float32Array) => sql<string>`${toSql(Array.from(vector))}::halfvec`;

/** How close two meanings are. 1 is the same. */
export const cosineSimilarity = (column: string, vector: Float32Array) =>
  sql<number>`1 - (${sql.ref(column)} <=> ${halfvec(vector)})`;

/** How far apart they are. Order by this one, because the vector indexes only know distance. */
export const cosineDistance = (column: string, vector: Float32Array) =>
  sql<number>`${sql.ref(column)} <=> ${halfvec(vector)}`;

/**
 * Row-level security removes rows after the vector index has picked its 40 or so. Someone who can
 * see little would get too few. With this, Postgres keeps looking until it has enough. The rows may
 * come slightly out of order, so callers sort them. It lasts for one transaction.
 */
export const enableIterativeScan = () =>
  sql`SELECT set_config('hnsw.iterative_scan', 'relaxed_order', true)`;

/** Escapes % and _, which mean something else in a LIKE pattern. */
export const literal = (text: string) =>
  text.toLowerCase().replace(/[\\%_]/g, (char) => `\\${char}`);
