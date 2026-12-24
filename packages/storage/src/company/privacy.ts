import {
  type ChatRef,
  EaraError,
  type Ids,
  type KeepDays,
  type NewJob,
  type PrivacyControls,
  type Scope,
} from '@eara/core';
import { sql } from 'kysely';
import { refusalsAsErrors } from '../common/errors/database.ts';
import type { Database } from '../database/connect.ts';
import { runInScope } from '../database/scope.ts';
import { enqueueJob } from '../worker/queues.ts';

/** How long memory is kept, exports, and removing someone. The database checks who is the owner. */
export function createPgPrivacyControls(db: Database, ids: Ids): PrivacyControls {
  return {
    keepDays: (scope) =>
      runInScope(db, scope, async (trx) => {
        const row = await trx
          .selectFrom('workspaces')
          .select('keep_days')
          .where('id', '=', scope.workspaceId)
          .executeTakeFirstOrThrow();
        return keepDaysOf(row.keep_days);
      }),

    setKeepDays: (scope, days) =>
      refusalsAsErrors(() =>
        runInScope(db, scope, async (trx) => {
          await sql`SELECT app_set_keep_days(${days})`.execute(trx);
        }),
      ),

    sendExport: (scope, now, askedIn) =>
      runInScope(db, scope, async (trx) => {
        const { rows } = await sql<{ email: string }>`
          SELECT email FROM app_member_addresses() WHERE person_id = ${scope.personId}
        `.execute(trx);
        const [asker] = rows;
        if (asker === undefined) throw new EaraError('forbidden', 'Only members have an export.');
        return enqueueJob(
          trx,
          ids,
          {
            kind: 'personal_export',
            dedupeKey: `${scope.personId}:${now.toISOString().slice(0, 13)}`,
            workspaceId: scope.workspaceId,
            payload: { scope: ownScope(scope), email: asker.email, removed: false, askedIn },
          },
          now,
        );
      }),

    // Removing them and queueing their export happen together, or not at all.
    removeMember: (scope, personId, now, askedIn) =>
      refusalsAsErrors(() =>
        runInScope(db, scope, async (trx) => {
          const { rows } = await sql<{ email: string }>`
            SELECT email FROM app_remove_member(${personId}, ${now})
          `.execute(trx);
          const [removed] = rows;
          if (removed === undefined) throw new EaraError('not_found', 'No such member.');
          await enqueueJob(
            trx,
            ids,
            exportOwed({ workspaceId: scope.workspaceId, personId }, removed.email, now, askedIn),
            now,
          );
        }),
      ),
  };
}

/** The export of someone who was removed. Queued at most once a day. */
export const exportOwed = (
  scope: Scope,
  email: string,
  now: Date,
  askedIn: ChatRef | null,
): NewJob => ({
  kind: 'personal_export',
  dedupeKey: `${scope.personId}:removed:${now.toISOString().slice(0, 10)}`,
  workspaceId: scope.workspaceId,
  payload: { scope, email, removed: true, askedIn },
});

/** Without listeners, because an export holds what one person sees alone. */
const ownScope = ({ workspaceId, personId }: { workspaceId: string; personId: string }) => ({
  workspaceId,
  personId,
});

const keepDaysOf = (days: number | null): KeepDays => (days === 90 || days === 365 ? days : null);
