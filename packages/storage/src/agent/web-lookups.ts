import type { WebLookupCounter } from '@eara/core';
import { sql } from 'kysely';
import type { Database } from '../database/connect.ts';
import { runInScope } from '../database/scope.ts';

/** How often a company used the web. It counts everyone's, so a function gives back the total. */
export function createPgWebLookupCounter(db: Database): WebLookupCounter {
  return {
    today: (scope, now) =>
      runInScope(db, scope, async (trx) => {
        const { rows } = await sql<{
          lookups: number;
        }>`SELECT app_web_lookups(${now}) AS lookups`.execute(trx);
        return rows[0]?.lookups ?? 0;
      }),
  };
}
