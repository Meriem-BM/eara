import { sql } from 'kysely';

// Known limit: under RLS, Postgres evaluates the policy before any condition whose
// operator isn't LEAKPROOF, and `@@` (ts_match_vq) isn't. So for app_user the GIN
// indexes on tsv can't serve these matches: Postgres scans the workspace's visible
// rows and filters. Fine at today's data sizes; the fix (a leakproof path or a
// different text index) is a schema decision, tracked with the BM25 work.

/**
 * A tsquery matching ANY of the words in `text` ('simple' config, like the tsv
 * columns). websearch_to_tsquery parses user text safely but ANDs the words, which
 * a planned search string of several keywords would rarely satisfy; swapping its
 * `&` for `|` keeps the safe parsing and gives OR semantics. Ranking then favours
 * rows matching more of the words.
 */
const anyWordQuery = (text: string) =>
  sql<string>`replace(websearch_to_tsquery('simple', ${text})::text, ' & ', ' | ')::tsquery`;

export const matchesText = (column: string, text: string) =>
  sql<boolean>`${sql.ref(column)} @@ ${anyWordQuery(text)}`;

export const textRank = (column: string, text: string) =>
  sql<number>`ts_rank_cd(${sql.ref(column)}, ${anyWordQuery(text)})`;
