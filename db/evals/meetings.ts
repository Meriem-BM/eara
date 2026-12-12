import { sql } from 'kysely';
import { withOwner } from '../common/owner.ts';

// Owner-role lookups for the evals only: which meeting each record, episode and
// thread came from. The evals need to see everything to judge whether an asker was
// shown something they shouldn't have, so this deliberately bypasses RLS. The
// running app never uses the owner role.

export interface MeetingIndex {
  /** record or episode id → external ids of the meetings it came from */
  sourceMeetings: Map<string, string[]>;
  /** thread id → external id */
  threadMeeting: Map<string, string>;
  /** external id → every record version sourced from that meeting */
  recordsByMeeting: Map<string, Array<{ id: string; kind: string; content: string }>>;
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
      content: string;
      current: boolean;
      external_id: string;
    }>`
      SELECT DISTINCT r.id, r.kind::text AS kind, r.content, t.external_id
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

    const recordsByMeeting = new Map<
      string,
      Array<{ id: string; kind: string; content: string }>
    >();
    for (const row of records.rows) {
      add(row.id, row.external_id);
      // Recall counts every version: a fact extracted and later superseded was still found.
      const list = recordsByMeeting.get(row.external_id) ?? [];
      list.push({ id: row.id, kind: row.kind, content: row.content });
      recordsByMeeting.set(row.external_id, list);
    }
    return {
      sourceMeetings,
      threadMeeting: new Map(threads.rows.map((row) => [row.id, row.external_id])),
      recordsByMeeting,
      recordEpisodes,
    };
  });
}
