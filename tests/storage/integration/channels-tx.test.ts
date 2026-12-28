import type { InboundMessage, NewInboundRow } from '@eara/core';
import { createDatabase, type Database } from '@storage/database/connect.ts';
import { createPgSystemStore } from '@storage/system.ts';
import { createPgInboundQueue } from '@storage/worker/queues.ts';
import { testEnv, withAdmin } from '@support/db.ts';
import {
  at,
  id,
  newEpisode,
  newThread,
  removeSystemFixtures,
  seedSystemFixtures,
  sys,
} from '@support/fixtures/storage.ts';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

let worker: Database;
const store = () => createPgSystemStore(worker);
const inWorkspace: ReturnType<typeof createPgSystemStore>['withSystemScope'] = (workspaceId, fn) =>
  store().withSystemScope(workspaceId, fn);

const SARA_CHAT = id(7801);
const minutes = (n: number) => new Date(at.getTime() + n * 60_000);

const payload = (thread: string, messageId: string): InboundMessage => ({
  channel: 'telegram',
  threadExternalId: thread,
  title: 'Notes to Eara',
  audience: [{ name: 'Sara Lindqvist', handles: [{ kind: 'telegram', value: '1001' }] }],
  message: {
    externalId: messageId,
    sender: { name: 'Sara Lindqvist', handles: [{ kind: 'telegram', value: '1001' }] },
    at: at.toISOString(),
    text: 'note',
  },
});

let rowNumber = 0;
const row = (
  thread: string,
  messageId: string,
  receivedAt = at,
  channel: 'telegram' | 'email' = 'telegram',
): NewInboundRow => {
  rowNumber += 1;
  return {
    id: id(7900 + rowNumber),
    connectionId: SARA_CHAT,
    channel,
    threadExternalId: thread,
    messageExternalId: messageId,
    payload: { ...payload(thread, messageId), channel },
    receivedAt,
  };
};

beforeAll(async () => {
  await seedSystemFixtures();
  // Links belong to members: Sara gets a login.
  await withAdmin((client) =>
    client.query('UPDATE people SET user_id = $1 WHERE id = $2', [sys.user, sys.sara]),
  );
  worker = createDatabase(testEnv.DATABASE_WORKER_URL, { maxConnections: 3 });
});

beforeEach(async () => {
  await withAdmin(async (client) => {
    await client.query('DELETE FROM inbound_messages WHERE workspace_id = ANY($1)', [
      [sys.workspace, sys.otherWorkspace],
    ]);
    await client.query('DELETE FROM connections WHERE workspace_id = ANY($1)', [
      [sys.workspace, sys.otherWorkspace],
    ]);
  });
  await inWorkspace(sys.workspace, (tx) =>
    tx.replaceConnection({
      id: SARA_CHAT,
      channel: 'telegram',
      externalRef: 'chat-1001',
      shared: false,
      ownerId: sys.sara,
      createdAt: at,
    }),
  );
});

afterAll(async () => {
  await worker.destroy();
  await removeSystemFixtures();
});

describe('connections', () => {
  it('moves a chat to the workspace that links it last', async () => {
    await inWorkspace(sys.otherWorkspace, (tx) =>
      tx.replaceConnection({
        id: id(7802),
        channel: 'telegram',
        externalRef: 'chat-1001',
        shared: false,
        ownerId: sys.outsider,
        createdAt: at,
      }),
    );
    const statuses = await withAdmin(
      async (client) =>
        (
          await client.query(
            `SELECT id, status FROM connections
             WHERE external_ref = 'chat-1001' AND workspace_id = ANY($1) ORDER BY id`,
            [[sys.workspace, sys.otherWorkspace]],
          )
        ).rows,
    );
    expect(statuses).toEqual([
      { id: SARA_CHAT, status: 'replaced' },
      { id: id(7802), status: 'active' },
    ]);
  });
});

describe('the buffer', () => {
  it('stores a message once, however often it is delivered', async () => {
    const first = row('chat-1001', 'chat-1001:1');
    expect(await inWorkspace(sys.workspace, (tx) => tx.bufferMessage(first))).toBe('buffered');
    expect(
      await inWorkspace(sys.workspace, (tx) => tx.bufferMessage({ ...first, id: id(7999) })),
    ).toBe('duplicate');
  });

  it('gives two workers different rows of the same thread', async () => {
    for (const n of [1, 2, 3, 4]) {
      await inWorkspace(sys.workspace, (tx) =>
        tx.bufferMessage(row('chat-1001', `chat-1001:${n}`)),
      );
    }
    let releaseFirst = () => {};
    const firstHolds = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    let firstClaimed: string[] = [];
    let signalClaimed = () => {};
    const claimed = new Promise<void>((resolve) => {
      signalClaimed = resolve;
    });
    const first = inWorkspace(sys.workspace, async (tx) => {
      firstClaimed = (await tx.claimInbound(SARA_CHAT, 'chat-1001', at, 2)).map((r) => r.id);
      signalClaimed();
      await firstHolds;
    });
    await claimed;
    const second = await inWorkspace(sys.workspace, async (tx) =>
      (await tx.claimInbound(SARA_CHAT, 'chat-1001', at, 10)).map((r) => r.id),
    );
    releaseFirst();
    await first;
    expect(firstClaimed).toHaveLength(2);
    expect(second).toHaveLength(2);
    expect(second.filter((rowId) => firstClaimed.includes(rowId))).toEqual([]);
  });

  it('reads the payload back as it was stored', async () => {
    const stored = row('chat-1001', 'chat-1001:9');
    await inWorkspace(sys.workspace, (tx) => tx.bufferMessage(stored));
    const [claimedRow] = await inWorkspace(sys.workspace, (tx) =>
      tx.claimInbound(SARA_CHAT, 'chat-1001', at, 10),
    );
    expect(claimedRow).toEqual({
      id: stored.id,
      payload: stored.payload,
      receivedAt: at,
      attempts: 0,
      triedAt: null,
    });
  });

  it('counts retries, gives new rows first, and leaves processed rows unclaimed', async () => {
    const [a, b, c] = [row('t', 't:1'), row('t', 't:2'), row('t', 't:3')];
    await inWorkspace(sys.workspace, async (tx) => {
      for (const r of [a, b, c]) await tx.bufferMessage(r);
      await tx.markInbound([a.id], 'retry', at);
      await tx.markInbound([b.id], 'processed', at);
    });
    const pending = await inWorkspace(sys.workspace, (tx) =>
      tx.claimInbound(SARA_CHAT, 't', at, 10),
    );
    expect(pending.map((r) => [r.id, r.attempts, r.triedAt])).toEqual([
      [c.id, 0, null],
      [a.id, 1, at],
    ]);
  });

  it('prunes only processed rows older than the cutoff', async () => {
    const [old, recent, pending] = [row('p', 'p:1'), row('p', 'p:2'), row('p', 'p:3')];
    await inWorkspace(sys.workspace, async (tx) => {
      for (const r of [old, recent, pending]) await tx.bufferMessage(r);
      await tx.markInbound([old.id], 'processed', minutes(0));
      await tx.markInbound([recent.id], 'processed', minutes(60));
    });
    expect(await inWorkspace(sys.workspace, (tx) => tx.deleteProcessedBefore(minutes(30)))).toBe(1);
    const left = await inWorkspace(sys.workspace, (tx) => tx.claimInbound(SARA_CHAT, 'p', at, 10));
    expect(left.map((r) => r.id)).toEqual([pending.id]);
  });
});

// The queue spans every workspace. Other files may leave rows in theirs.
const readyHere = async (maxBatch: number) =>
  (await createPgInboundQueue(worker).readyThreads(minutes(20), maxBatch)).filter(
    (thread) => thread.workspaceId === sys.workspace,
  );

describe('ready threads', () => {
  it('waits while the owner of the link is no longer a member', async () => {
    await inWorkspace(sys.workspace, (tx) =>
      tx.bufferMessage(row('mail', '<x@example.test>', at, 'email')),
    );
    await withAdmin((client) =>
      client.query('UPDATE people SET user_id = NULL WHERE id = $1', [sys.sara]),
    );
    try {
      expect(await readyHere(3)).toEqual([]);
    } finally {
      await withAdmin((client) =>
        client.query('UPDATE people SET user_id = $1 WHERE id = $2', [sys.user, sys.sara]),
      );
    }
  });

  it('lists a thread once quiet, once full, and an email at once', async () => {
    await inWorkspace(sys.workspace, async (tx) => {
      await tx.bufferMessage(row('quiet', 'quiet:1', minutes(0)));
      await tx.bufferMessage(row('busy', 'busy:1', minutes(25)));
      await tx.bufferMessage(row('mail', '<m@example.test>', minutes(25), 'email'));
      for (const n of [1, 2, 3]) await tx.bufferMessage(row('full', `full:${n}`, minutes(25)));
    });
    const ready = await readyHere(3);
    expect(ready.map((thread) => thread.threadExternalId).sort()).toEqual([
      'full',
      'mail',
      'quiet',
    ]);
    expect(ready[0]).toMatchObject({
      workspaceId: sys.workspace,
      connectionId: SARA_CHAT,
      ownerId: sys.sara,
    });
  });
});

describe('threads', () => {
  it('finds the newest episode that is not deleted', async () => {
    const threadId = id(7811);
    const last = await inWorkspace(sys.workspace, async (tx) => {
      await tx.insertThread(newThread(threadId, sys.sharedSet));
      await tx.insertEpisodes([
        { ...newEpisode(id(7821), threadId, sys.sharedSet), occurredAt: minutes(0) },
        { ...newEpisode(id(7822), threadId, sys.sharedSet), occurredAt: minutes(10) },
      ]);
      return tx.findLastEpisode(threadId);
    });
    expect(last?.id).toBe(id(7822));
    const afterDelete = await inWorkspace(sys.workspace, async (tx) => {
      await tx.eraseEpisodes({ threadId }, at);
      return tx.findLastEpisode(threadId);
    });
    expect(afterDelete).toBeNull();
  });

  it('changes who can see a thread', async () => {
    const threadId = id(7812);
    const thread = await inWorkspace(sys.workspace, async (tx) => {
      await tx.insertThread(newThread(threadId, sys.privateSet));
      await tx.setThreadAudience(threadId, sys.sharedSet);
      return tx.findThread(threadId);
    });
    expect(thread?.audienceSetId).toBe(sys.sharedSet);
  });
});

describe('identities', () => {
  it('adds a handle once', async () => {
    const add = () =>
      inWorkspace(sys.workspace, (tx) =>
        tx.addIdentity({ personId: sys.lina, kind: 'telegram', value: '2002', confidence: 1 }),
      );
    await add();
    await add();
    const matches = await inWorkspace(sys.workspace, (tx) =>
      tx.findPeopleByIdentity('telegram', ['2002']),
    );
    expect(matches.map((match) => match.person.id)).toEqual([sys.lina]);
  });
});
