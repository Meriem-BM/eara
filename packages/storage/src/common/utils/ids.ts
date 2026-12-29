import { sql } from 'kysely';

/** Matches one of these ids. An empty list matches nothing. */
export const anyOf = (ids: readonly string[]) => sql<string>`ANY(${[...ids]}::uuid[])`;
