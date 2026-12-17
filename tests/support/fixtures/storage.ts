import type { NewEpisode, NewRecord } from '@eara/core';
import { withAdmin } from '../db.ts';
import { testUuid } from '../mocks/runtime.ts';

// Workspace for the SystemTx / ScopedTx adapter tests. Ids differ from rls.test.ts,
// so the files can never step on each other's rows.

const id = testUuid;

export const sys = {
  user: id(7001),
  otherUser: id(7002),
  workspace: id(7101),
  otherWorkspace: id(7102),
  sara: id(7201),
  lina: id(7202),
  outsider: id(7203),
  privateSet: id(7301),
  sharedSet: id(7302),
} as const;

export { id };

export const at = new Date('2026-11-12T13:00:00Z');

/** A 768-dim vector with the given leading values; the rest are zero. */
export const vector = (...values: number[]) =>
  Float32Array.from({ length: 768 }, (_, index) => values[index] ?? 0);

export async function removeSystemFixtures(): Promise<void> {
  await withAdmin(async (client) => {
    await client.query('DELETE FROM workspaces WHERE id = ANY($1)', [
      [sys.workspace, sys.otherWorkspace],
    ]);
    await client.query('DELETE FROM users WHERE id = ANY($1)', [[sys.user, sys.otherUser]]);
  });
}

/** Two workspaces, Sara and Lina in the first, a private set {Sara} and a shared set {Sara, Lina}. */
export async function seedSystemFixtures(): Promise<void> {
  await removeSystemFixtures();
  await withAdmin(async (client) => {
    // Every test inserts the same few vectors. The index is approximate, and loses its
    // way among hundreds of deleted copies of them.
    await client.query('VACUUM records, episodes, entities');
    await client.query('BEGIN');
    await client.query(
      `INSERT INTO users (id, email) VALUES ($1, 'sys-sara@example.test'), ($2, 'sys-other@example.test')`,
      [sys.user, sys.otherUser],
    );
    await client.query(
      `INSERT INTO workspaces (id, name, owner_id) VALUES ($1, 'Fernway', $2), ($3, 'Other', $4)`,
      [sys.workspace, sys.user, sys.otherWorkspace, sys.otherUser],
    );
    await client.query(
      `INSERT INTO people (id, workspace_id, display_name) VALUES
        ($1, $4, 'Sara Lindqvist'), ($2, $4, 'Lina'), ($3, $5, 'Outsider')`,
      [sys.sara, sys.lina, sys.outsider, sys.workspace, sys.otherWorkspace],
    );
    await client.query(
      `INSERT INTO audience_sets (id, workspace_id, member_hash, size) VALUES
        ($1, $3, 'sys-private', 1), ($2, $3, 'sys-shared', 2)`,
      [sys.privateSet, sys.sharedSet, sys.workspace],
    );
    await client.query(
      `INSERT INTO audience_set_members (workspace_id, set_id, person_id) VALUES
        ($1, $2, $4), ($1, $3, $4), ($1, $3, $5)`,
      [sys.workspace, sys.privateSet, sys.sharedSet, sys.sara, sys.lina],
    );
    await client.query('COMMIT');
  });
}

export const newThread = (threadId: string, audienceSetId: string, externalId = threadId) => ({
  id: threadId,
  channel: 'meeting' as const,
  externalId,
  title: 'Fernway weekly',
  seriesKey: 'fernway-weekly',
  startedAt: at,
  audienceSetId,
  sharedWithCompany: false,
});

export const newEpisode = (
  episodeId: string,
  threadId: string,
  audienceSetId: string,
  content = `Sara: episode ${episodeId}`,
): NewEpisode => ({
  id: episodeId,
  threadId,
  channel: 'meeting',
  authorId: sys.sara,
  audienceSetId,
  occurredAt: at,
  ingestedAt: at,
  content,
  contentHash: `hash-${episodeId}`,
  startMs: 0,
  endMs: 90_000,
  meta: {
    turns: [
      {
        speaker: 'Sara',
        personId: sys.sara,
        startMs: 0,
        endMs: 90_000,
        charStart: 0,
        charEnd: content.length,
      },
    ],
  },
  embedding: vector(1),
});

export const newRecord = (
  recordId: string,
  episodeId: string,
  overrides: Partial<NewRecord> = {},
): NewRecord => ({
  id: recordId,
  kind: 'decision',
  content: `Record ${recordId}`,
  attrs: {},
  assertedBy: sys.sara,
  heldBy: null,
  commitmentState: null,
  audienceSetId: sys.sharedSet,
  chainId: recordId,
  version: 1,
  validFrom: at,
  recordedAt: at,
  confidence: 0.9,
  extractor: 'extract@test',
  embedText: `Record ${recordId}`,
  embedding: vector(1),
  entityIds: [],
  source: { episodeId, quote: 'Sara', charStart: 0, charEnd: 4 },
  ...overrides,
});

/** Deterministic numbers in [0, 1) (mulberry32), so the test data is the same every run. */
export function seededRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
