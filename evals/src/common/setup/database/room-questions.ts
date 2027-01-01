import { JOBS, type JobPayload } from '@eara/core';
import { withOwner } from '@eara/db/owner';
import { sql } from 'kysely';

/**
 * Takes what the calls of this workspace asked about who is there, in place of the worker. Owner role,
 * evals only.
 */
export function takeRoomQuestions(
  adminUrl: string,
  workspaceId: string,
): Promise<JobPayload<'confirm_people'>[]> {
  return withOwner(adminUrl, async (db) => {
    const { rows } = await sql<{ payload: unknown }>`
      DELETE FROM jobs WHERE kind = 'confirm_people' AND workspace_id = ${workspaceId}
      RETURNING payload`.execute(db);
    return rows.map(({ payload }) => JOBS.confirm_people.parse(payload));
  });
}
