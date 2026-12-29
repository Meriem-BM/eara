import { removeWorkspace, seedFernway, stableUuid } from '@eara/db/seed';
import { indexMeetings } from '@evals/common/setup/database/meetings.ts';
import { ownerUrl, withOwner } from '@support/db.ts';
import { sql } from 'kysely';
import { afterAll, describe, expect, it } from 'vitest';

const workspace = { id: stableUuid('workspace:db-meetings-test'), name: 'Fernway' };
const audienceSetId = stableUuid('meetings-test:audience');
const threadId = stableUuid('meetings-test:thread');
const episodeId = stableUuid('meetings-test:episode');
const recordId = stableUuid('meetings-test:record');

afterAll(() => removeWorkspace(ownerUrl, workspace.id));

describe('indexMeetings', () => {
  it('lists each record with its id, and the episodes it came from', async () => {
    await removeWorkspace(ownerUrl, workspace.id);
    await seedFernway(ownerUrl, workspace);
    await withOwner(async (db) => {
      await sql`INSERT INTO audience_sets (id, workspace_id, member_hash, size)
        VALUES (${audienceSetId}, ${workspace.id}, 'meetings-test', 1)`.execute(db);
      await sql`INSERT INTO threads (id, workspace_id, channel, external_id, audience_set_id)
        VALUES (${threadId}, ${workspace.id}, 'meeting', 'm1', ${audienceSetId})`.execute(db);
      await sql`INSERT INTO episodes (id, workspace_id, thread_id, channel, audience_set_id, occurred_at, content, content_hash)
        VALUES (${episodeId}, ${workspace.id}, ${threadId}, 'meeting', ${audienceSetId},
                '2026-11-01T10:00:00Z', 'We launch on Dec 15.', 'hash')`.execute(db);
      await sql`INSERT INTO records (id, workspace_id, kind, content, audience_set_id, chain_id, valid_from, extractor, embed_text)
        VALUES (${recordId}, ${workspace.id}, 'decision', 'Launch on Dec 15.', ${audienceSetId},
                ${recordId}, '2026-11-01T10:00:00Z', 'extract@test', 'Launch on Dec 15.')`.execute(
        db,
      );
      await sql`INSERT INTO record_sources (record_id, episode_id)
        VALUES (${recordId}, ${episodeId})`.execute(db);
    });

    const index = await indexMeetings(ownerUrl, workspace.id);

    expect(index.recordsByMeeting.get('m1')).toEqual([
      { id: recordId, kind: 'decision', person: null, content: 'Launch on Dec 15.' },
    ]);
    expect(index.recordEpisodes.get(recordId)).toEqual([episodeId]);
  });
});
