import { withOwner } from '@eara/db/owner';
import { sql } from 'kysely';
import type { MeetingIndex } from '../../types/database.ts';

// Which meeting each thing in memory came from. Owner role, evals only: it sees everything, to
// check whether an asker was shown something they shouldn't have been.

interface RecordRow {
  id: string;
  kind: string;
  person: string | null;
  content: string;
  current: boolean;
  meeting: string;
}

export function indexMeetings(adminUrl: string, workspaceId: string): Promise<MeetingIndex> {
  return withOwner(adminUrl, async (db) => {
    const { rows: threads } = await sql<{ id: string; meeting: string }>`
      SELECT id, external_id AS meeting FROM threads WHERE workspace_id = ${workspaceId}`.execute(
      db,
    );
    const { rows: episodes } = await sql<{ id: string; meeting: string }>`
      SELECT e.id, t.external_id AS meeting FROM episodes e JOIN threads t ON t.id = e.thread_id
      WHERE e.workspace_id = ${workspaceId}`.execute(db);
    const { rows: records } = await sql<RecordRow>`
      SELECT DISTINCT r.id, r.kind::text AS kind, r.content, t.external_id AS meeting,
        r.valid_to IS NULL AND r.retracted_at IS NULL AS current,
        (SELECT p.display_name FROM people p
         WHERE p.id = coalesce(r.held_by, r.asserted_by)) AS person
      FROM records r
      JOIN record_sources rs ON rs.record_id = r.id
      JOIN episodes e ON e.id = rs.episode_id
      JOIN threads t ON t.id = e.thread_id
      WHERE r.workspace_id = ${workspaceId}`.execute(db);
    const { rows: sources } = await sql<{ record: string; episode: string }>`
      SELECT rs.record_id AS record, rs.episode_id AS episode FROM record_sources rs
      JOIN records r ON r.id = rs.record_id
      WHERE r.workspace_id = ${workspaceId}
      ORDER BY rs.record_id, rs.episode_id`.execute(db);

    return {
      sourceMeetings: grouped([...episodes, ...records].map(({ id, meeting }) => [id, meeting])),
      threadMeeting: new Map(threads.map(({ id, meeting }) => [id, meeting])),
      // Every version counts: a fact that was replaced later was still found.
      recordsByMeeting: grouped(
        records.map(({ meeting, id, kind, person, content }) => [
          meeting,
          { id, kind, person, content },
        ]),
      ),
      current: new Set(records.filter(({ current }) => current).map(({ id }) => id)),
      recordEpisodes: grouped(sources.map(({ record, episode }) => [record, episode])),
    };
  });
}

/** Every value under its key, in the order they came. */
function grouped<Value>(pairs: ReadonlyArray<readonly [string, Value]>): Map<string, Value[]> {
  const groups = new Map<string, Value[]>();
  for (const [key, value] of pairs) {
    const group = groups.get(key);
    if (group === undefined) groups.set(key, [value]);
    else group.push(value);
  }
  return groups;
}
