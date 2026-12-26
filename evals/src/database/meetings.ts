import { withOwner } from '@eara/db/owner';
import { sql } from 'kysely';

// Owner-role lookups for the evals only: which meeting each record, episode and
// thread came from. The evals need to see everything to judge whether an asker was
// shown something they shouldn't have, so this deliberately bypasses RLS. The
// running app never uses the owner role.

export interface MeetingRecord {
  id: string;
  kind: string;
  /** Whose promise or opinion it is. Null when it is the group's, or nobody's. */
  person: string | null;
  content: string;
}

export interface MeetingIndex {
  /** record or episode id → external ids of the meetings it came from */
  sourceMeetings: Map<string, string[]>;
  /** thread id → external id */
  threadMeeting: Map<string, string>;
  /** external id → every record version sourced from that meeting */
  recordsByMeeting: Map<string, MeetingRecord[]>;
  /** Records still true today: not replaced, not taken back. */
  current: ReadonlySet<string>;
  /** record id → ids of the episodes it was extracted from */
  recordEpisodes: Map<string, string[]>;
}

export async function indexMeetings(adminUrl: string, workspaceId: string): Promise<MeetingIndex> {
  return withOwner(adminUrl, async (db) => {
    const threads = await sql<{ id: string; external_id: string }>`
      SELECT id, external_id FROM threads WHERE workspace_id = ${workspaceId}`.execute(db);
    const episodes = await sql<{ id: string; external_id: string }>`
      SELECT e.id, t.external_id FROM episodes e JOIN threads t ON t.id = e.thread_id
      WHERE e.workspace_id = ${workspaceId}`.execute(db);
    const records = await sql<{
      id: string;
      kind: string;
      person: string | null;
      content: string;
      current: boolean;
      external_id: string;
    }>`
      SELECT DISTINCT r.id, r.kind::text AS kind, r.content, t.external_id,
        r.valid_to IS NULL AND r.retracted_at IS NULL AS current,
        (SELECT p.display_name FROM people p
         WHERE p.id = coalesce(r.held_by, r.asserted_by)) AS person
      FROM records r
      JOIN record_sources rs ON rs.record_id = r.id
      JOIN episodes e ON e.id = rs.episode_id
      JOIN threads t ON t.id = e.thread_id
      WHERE r.workspace_id = ${workspaceId}`.execute(db);

    const sourceMeetings = new Map<string, string[]>();
    const add = (id: string, meeting: string) => {
      const meetings = sourceMeetings.get(id) ?? [];
      if (!meetings.includes(meeting)) meetings.push(meeting);
      sourceMeetings.set(id, meetings);
    };
    for (const row of episodes.rows) add(row.id, row.external_id);
    const sources = await sql<{ record_id: string; episode_id: string }>`
      SELECT rs.record_id, rs.episode_id FROM record_sources rs
      JOIN records r ON r.id = rs.record_id
      WHERE r.workspace_id = ${workspaceId}
      ORDER BY rs.record_id, rs.episode_id`.execute(db);
    const recordEpisodes = new Map<string, string[]>();
    for (const row of sources.rows) {
      recordEpisodes.set(row.record_id, [
        ...(recordEpisodes.get(row.record_id) ?? []),
        row.episode_id,
      ]);
    }

    const recordsByMeeting = new Map<string, MeetingRecord[]>();
    for (const row of records.rows) {
      add(row.id, row.external_id);
      // Recall counts every version: a fact extracted and later superseded was still found.
      const list = recordsByMeeting.get(row.external_id) ?? [];
      list.push({ id: row.id, kind: row.kind, person: row.person, content: row.content });
      recordsByMeeting.set(row.external_id, list);
    }
    return {
      sourceMeetings,
      threadMeeting: new Map(threads.rows.map((row) => [row.id, row.external_id])),
      recordsByMeeting,
      current: new Set(records.rows.filter((row) => row.current).map((row) => row.id)),
      recordEpisodes,
    };
  });
}
