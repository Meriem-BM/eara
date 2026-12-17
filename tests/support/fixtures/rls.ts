import { withAdmin } from '../db.ts';
import { testUuid } from '../mocks/runtime.ts';

// The workspace the RLS tests read: seeded as the owner, so tests start from known rows.

const id = testUuid;

// Fixed ids. Two workspaces: Fernway (W) and an unrelated tenant (W2).
// Sara and Lina share a meeting; Sara alone holds a private one.
export const ids = {
  userSara: id(9001),
  userOther: id(9002),
  workspace: id(9101),
  otherWorkspace: id(9102),
  sara: id(9201),
  lina: id(9202),
  outsider: id(9203),
  privateSet: id(9301),
  sharedSet: id(9302),
  otherSet: id(9303),
  privateThread: id(9401),
  sharedThread: id(9402),
  otherThread: id(9403),
  privateEpisode: id(9501),
  sharedEpisode: id(9502),
  otherEpisode: id(9503),
  privateRecord: id(9601),
  sharedRecord: id(9602),
  otherRecord: id(9603),
  privateEntity: id(9701),
  sharedEntity: id(9702),
  saraAnswer: id(9801),
  chain: id(9901),
  connection: id(9951),
  otherConnection: id(9952),
  retiredConnection: id(9953),
  inbound: id(9961),
  otherInbound: id(9962),
} as const;

export const scopes = {
  sara: { workspaceId: ids.workspace, personId: ids.sara },
  lina: { workspaceId: ids.workspace, personId: ids.lina },
  // A real person, but pointed at a workspace they don't belong to.
  outsiderInFernway: { workspaceId: ids.workspace, personId: ids.outsider },
  saraInOtherWorkspace: { workspaceId: ids.otherWorkspace, personId: ids.sara },
} as const;

export async function removeFixtures(): Promise<void> {
  await withAdmin(async (client) => {
    await client.query('DELETE FROM workspaces WHERE id = ANY($1)', [
      [ids.workspace, ids.otherWorkspace],
    ]);
    await client.query('DELETE FROM users WHERE id = ANY($1)', [[ids.userSara, ids.userOther]]);
  });
}

/** Seeds through the owner role, which bypasses RLS, so the tests start from known rows. */
export async function seedFixtures(): Promise<void> {
  await removeFixtures();
  await withAdmin(async (client) => {
    await client.query('BEGIN');
    const q = (text: string, values: unknown[]) => client.query(text, values);
    await q(
      `INSERT INTO users (id, email, name) VALUES
        ($1, 'rls-sara@example.test', 'Sara'), ($2, 'rls-other@example.test', 'Other')`,
      [ids.userSara, ids.userOther],
    );
    await q(
      `INSERT INTO workspaces (id, name, owner_id) VALUES ($1, 'Fernway', $2), ($3, 'Other', $4)`,
      [ids.workspace, ids.userSara, ids.otherWorkspace, ids.userOther],
    );
    await q(
      `INSERT INTO people (id, workspace_id, user_id, role, display_name) VALUES
        ($1, $4, $5, 'owner', 'Sara Lindqvist'),
        ($2, $4, NULL, NULL, 'Lina'),
        ($3, $6, $7, 'owner', 'Outsider')`,
      [
        ids.sara,
        ids.lina,
        ids.outsider,
        ids.workspace,
        ids.userSara,
        ids.otherWorkspace,
        ids.userOther,
      ],
    );
    await q(
      `INSERT INTO identities (workspace_id, person_id, kind, value) VALUES
        ($1, $2, 'email', 'sara@fernway.test'), ($1, $3, 'email', 'lina@fernway.test')`,
      [ids.workspace, ids.sara, ids.lina],
    );
    await q(
      `INSERT INTO audience_sets (id, workspace_id, member_hash, size) VALUES
        ($1, $4, 'hash-private', 1), ($2, $4, 'hash-shared', 2), ($3, $5, 'hash-other', 1)`,
      [ids.privateSet, ids.sharedSet, ids.otherSet, ids.workspace, ids.otherWorkspace],
    );
    await q(
      `INSERT INTO audience_set_members (workspace_id, set_id, person_id) VALUES
        ($1, $2, $4), ($1, $3, $4), ($1, $3, $5), ($6, $7, $8)`,
      [
        ids.workspace,
        ids.privateSet,
        ids.sharedSet,
        ids.sara,
        ids.lina,
        ids.otherWorkspace,
        ids.otherSet,
        ids.outsider,
      ],
    );
    await q(
      `INSERT INTO threads (id, workspace_id, channel, external_id, title, audience_set_id) VALUES
        ($1, $4, 'meeting', 'private-1on1', '1:1 Sara (private)', $5),
        ($2, $4, 'meeting', 'weekly', 'Fernway weekly', $6),
        ($3, $7, 'meeting', 'other', 'Other tenant meeting', $8)`,
      [
        ids.privateThread,
        ids.sharedThread,
        ids.otherThread,
        ids.workspace,
        ids.privateSet,
        ids.sharedSet,
        ids.otherWorkspace,
        ids.otherSet,
      ],
    );
    for (const [episode, workspace, thread, set, content] of [
      [
        ids.privateEpisode,
        ids.workspace,
        ids.privateThread,
        ids.privateSet,
        'Sara: Omar leads the payments rework.',
      ],
      [
        ids.sharedEpisode,
        ids.workspace,
        ids.sharedThread,
        ids.sharedSet,
        'Sara: Launch moves to January 20.',
      ],
      [ids.otherEpisode, ids.otherWorkspace, ids.otherThread, ids.otherSet, 'Outsider: unrelated.'],
    ] as const) {
      await q(
        `INSERT INTO episodes (id, workspace_id, thread_id, channel, audience_set_id, occurred_at, content, content_hash)
         VALUES ($1, $2, $3, 'meeting', $4, '2026-11-19T10:00:00Z', $5, md5($5))`,
        [episode, workspace, thread, set, content],
      );
    }
    for (const [record, workspace, set, content, chain] of [
      [
        ids.privateRecord,
        ids.workspace,
        ids.privateSet,
        'Omar leads the payments rework.',
        id(9911),
      ],
      [
        ids.sharedRecord,
        ids.workspace,
        ids.sharedSet,
        'Fernway launch is on 2026-01-20.',
        ids.chain,
      ],
      [ids.otherRecord, ids.otherWorkspace, ids.otherSet, 'Unrelated tenant fact.', id(9913)],
    ] as const) {
      await q(
        `INSERT INTO records (id, workspace_id, kind, content, audience_set_id, chain_id, valid_from, extractor, embed_text)
         VALUES ($1, $2, 'decision', $3, $4, $5, '2026-11-19T10:00:00Z', 'extract@test', $3)`,
        [record, workspace, content, set, chain],
      );
    }
    await q(
      `INSERT INTO record_sources (record_id, episode_id, quote) VALUES
        ($1, $2, 'Omar leads the payments rework.'), ($3, $4, 'Launch moves to January 20.')`,
      [ids.privateRecord, ids.privateEpisode, ids.sharedRecord, ids.sharedEpisode],
    );
    await q(
      `INSERT INTO entities (id, workspace_id, kind, canonical_name) VALUES
        ($1, $3, 'project', 'Payments rework'), ($2, $3, 'client', 'Fernway')`,
      [ids.privateEntity, ids.sharedEntity, ids.workspace],
    );
    await q(
      `INSERT INTO entity_aliases (workspace_id, entity_id, alias) VALUES
        ($1, $2, 'the payments thing'), ($1, $3, 'FW')`,
      [ids.workspace, ids.privateEntity, ids.sharedEntity],
    );
    await q(`INSERT INTO record_entities (record_id, entity_id) VALUES ($1, $2), ($3, $4)`, [
      ids.privateRecord,
      ids.privateEntity,
      ids.sharedRecord,
      ids.sharedEntity,
    ]);
    // An edge that crosses audiences: visible only to someone who can see both ends.
    await q(
      `INSERT INTO record_edges (from_id, to_id, kind, created_by) VALUES ($1, $2, 'refines', 'test')`,
      [ids.sharedRecord, ids.privateRecord],
    );
    await q(
      `INSERT INTO answers (id, workspace_id, asker_id, surface, question, answer, model)
       VALUES ($1, $2, $3, 'api', 'Who leads payments?', 'Omar.', 'answer@test')`,
      [ids.saraAnswer, ids.workspace, ids.sara],
    );
    await q(
      `INSERT INTO assistants (workspace_id, name, role, languages, timezone) VALUES
        ($1, 'Eara', 'Executive Assistant', '{en}', 'UTC'),
        ($2, 'Other Eara', 'Executive Assistant', '{en}', 'UTC')`,
      [ids.workspace, ids.otherWorkspace],
    );
    // A Telegram chat linked to each workspace, a retired link, and one buffered message each.
    await q(
      `INSERT INTO connections (id, workspace_id, channel, owner_id, external_ref, status) VALUES
        ($1, $4, 'telegram', $5, 'chat-sara', 'active'),
        ($2, $6, 'telegram', $7, 'chat-other', 'active'),
        ($3, $4, 'telegram', $5, 'chat-old', 'replaced')`,
      [
        ids.connection,
        ids.otherConnection,
        ids.retiredConnection,
        ids.workspace,
        ids.sara,
        ids.otherWorkspace,
        ids.outsider,
      ],
    );
    await q(
      `INSERT INTO identities (workspace_id, person_id, kind, value) VALUES
        ($1, $2, 'telegram', '1001'), ($1, $3, 'telegram', '1002')`,
      [ids.workspace, ids.sara, ids.lina],
    );
    await q(
      `INSERT INTO inbound_messages
         (id, workspace_id, connection_id, channel, thread_external_id, message_external_id, payload)
       VALUES ($1, $3, $4, 'telegram', 'chat-sara', 'chat-sara:1', '{}'),
              ($2, $5, $6, 'telegram', 'chat-other', 'chat-other:1', '{}')`,
      [
        ids.inbound,
        ids.otherInbound,
        ids.workspace,
        ids.connection,
        ids.otherWorkspace,
        ids.otherConnection,
      ],
    );
    await client.query('COMMIT');
  });
}
