import { shareCompanyKnowledge } from '@memory/consolidation/sharing/share-company-knowledge.ts';
import { ingestConversation } from '@memory/ingestion/ingest.ts';
import { withAdmin } from '@support/db.ts';
import { chat, said } from '@support/fixtures/conversations.ts';
import { addIdentity } from '@support/harnesses/workspace.ts';
import {
  people,
  scopeOf,
  type WriteHarness,
  workspaceId,
  writeHarness,
} from '@support/harnesses/write.ts';
import { testUuid } from '@support/mocks/runtime.ts';
import { beforeEach, describe, expect, it } from 'vitest';

// Someone who joins after the founder's interview sees what the founder told the
// company, and still nothing from conversations they weren't part of.

const sara = { name: 'Sara Lindqvist', telegram: '1001' };
const late = testUuid(0xa4);

let h: WriteHarness;
beforeEach(async () => {
  h = await writeHarness();
  await addIdentity(workspaceId, people.sara, sara.telegram, 'telegram');
  h.extracts(
    said({ quote: 'We sell payroll software to small firms.', speaker: 'Sara Lindqvist' }),
  );
  await ingestConversation(h.deps, scopeOf(people.sara), {
    ...chat('interview-1', [sara], [[sara, 'We sell payroll software to small firms.', 0]]),
    sharedWithCompany: true,
  });
  // Joins after the interview, as app_join_workspace does.
  await withAdmin(async (client) => {
    await client.query('DELETE FROM users WHERE id = $1', [late]);
    await client.query(`INSERT INTO users (id, email) VALUES ($1, 'memory-late@example.test')`, [
      late,
    ]);
    await client.query(
      `INSERT INTO people (id, workspace_id, user_id, role, display_name)
       VALUES ($1, $2, $1, 'member', 'Late Joiner')`,
      [late, workspaceId],
    );
  });
});

const audienceOf = async (content: string) => {
  const rows = await h.read();
  const record = rows.records.find((r) => r.content.includes(content) && r.retractedAt === null);
  return h.membersOf(record?.audienceSetId ?? '');
};

describe('company knowledge for someone who joins later', () => {
  it('a member who joins later sees company knowledge', async () => {
    expect(await audienceOf('payroll')).not.toContain(late);
    await shareCompanyKnowledge(h.deps, workspaceId, late);
    expect(await audienceOf('payroll')).toContain(late);
    const rows = await h.read();
    const thread = rows.threads.find((t) => t.externalId === 'interview-1');
    expect(await h.membersOf(thread?.audienceSetId ?? '')).toContain(late);
    for (const episode of rows.episodes.filter((e) => e.threadId === thread?.id)) {
      expect(await h.membersOf(episode.audienceSetId)).toContain(late);
    }
  });

  it('a record that also cites a private meeting stays private', async () => {
    h.extracts(said({ quote: 'We sell payroll software to bakeries.', speaker: 'Sara Lindqvist' }));
    h.resolves((input) => {
      const target = input.existing[0];
      return target === undefined
        ? { result: 'new', reason: 'test' }
        : { result: 'duplicate', targetId: target.id, reason: 'test' };
    });
    await ingestConversation(
      h.deps,
      scopeOf(people.sara),
      chat('private-1', [sara], [[sara, 'We sell payroll software to bakeries.', 5]]),
    );
    expect(await audienceOf('payroll')).toEqual([people.sara]);

    await shareCompanyKnowledge(h.deps, workspaceId, late);
    expect(await audienceOf('payroll')).toEqual([people.sara]);
  });

  it('sharing twice changes nothing', async () => {
    const first = await shareCompanyKnowledge(h.deps, workspaceId, late);
    expect(first.threads).toBe(1);
    expect(await shareCompanyKnowledge(h.deps, workspaceId, late)).toEqual({
      threads: 0,
      episodes: 0,
      records: 0,
    });
  });
});
