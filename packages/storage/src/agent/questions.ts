import type { QuestionCounter } from '@eara/core';
import { sql } from 'kysely';
import type { Database } from '../database/connect.ts';
import { runInScope } from '../database/scope.ts';

/** How many questions were asked. It counts everyone's, so a function gives back only the totals. */
export function createPgQuestionCounter(db: Database): QuestionCounter {
  return {
    count: (scope, now) =>
      runInScope(db, scope, async (trx) => {
        const { rows } = await sql<{
          last_minute: number;
          today: number;
          company_today: number;
          everyone_today: number;
        }>`SELECT * FROM app_question_counts(${now})`.execute(trx);
        const [counts] = rows;
        if (counts === undefined) throw new Error('app_question_counts returned no row');
        return {
          lastMinute: counts.last_minute,
          today: counts.today,
          companyToday: counts.company_today,
          everyoneToday: counts.everyone_today,
        };
      }),
  };
}
