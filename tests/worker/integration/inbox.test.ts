import type { InboundMessage } from '@eara/core';
import { createMemoryWriter } from '@eara/memory';
import { createPgInboundQueue } from '@eara/storage/system';
import { openDatabases, withOwner } from '@support/db.ts';
import { said } from '@support/fixtures/conversations.ts';
import {
  people,
  scopeOf,
  type WriteHarness,
  workspaceId,
  writeHarness,
} from '@support/harnesses/write.ts';
import { fixedClock } from '@support/mocks/runtime.ts';
import { drainInbox } from '@worker/inbox/drain.ts';
import { sql } from 'kysely';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

// One tick of the worker: every ready thread is drained, the rest wait.

const databases = openDatabases();
const clearPending = () =>
  withOwner((db) => sql`DELETE FROM inbound_messages WHERE status = 'pending'`.execute(db));
afterAll(async () => {
  await clearPending();
  await databases.close();
});

const sara = { name: 'Sara Lindqvist', handles: [{ kind: 'telegram' as const, value: '1001' }] };
const BUFFERED_AT = new Date('2026-12-08T10:00:00Z'); // the write harness clock
const limits = { quietMs: 10 * 60_000, maxBatch: 30 };

let h: WriteHarness;
let connectionId: string;
beforeEach(async () => {
  // Every pending row in the test database is this file's: other files leave theirs behind.
  await clearPending();
  h = await writeHarness();
  ({ connectionId } = await createMemoryWriter(h.deps).linkChannel(scopeOf(people.sara), {
    channel: 'telegram',
    externalRef: 'chat-1001',
    identity: { kind: 'telegram', value: '1001' },
  }));
});

const message = (
  thread: string,
  n: number,
  text: string,
  channel: 'telegram' | 'email' = 'telegram',
): InboundMessage => ({
  channel,
  threadExternalId: thread,
  title: 'Notes to Eara',
  audience: [sara],
  message: { externalId: `${thread}:${n}`, sender: sara, at: BUFFERED_AT.toISOString(), text },
});

const buffer = (inbound: InboundMessage) =>
  createMemoryWriter(h.deps).bufferMessage(
    { connectionId, workspaceId, ownerId: people.sara },
    inbound,
  );

const tick = (minutesLater: number) =>
  drainInbox({
    queue: createPgInboundQueue(databases.worker),
    write: createMemoryWriter(h.deps),
    clock: fixedClock(new Date(BUFFERED_AT.getTime() + minutesLater * 60_000)),
    limits,
  });

const pending = () =>
  withOwner(async (db) =>
    (
      await sql<{ thread_external_id: string }>`
        SELECT DISTINCT thread_external_id FROM inbound_messages
        WHERE workspace_id = ${workspaceId} AND status = 'pending' ORDER BY 1`.execute(db)
    ).rows.map((row) => row.thread_external_id),
  );

describe('drainInbox', () => {
  it('does nothing when no thread is ready', async () => {
    await buffer(message('chat-1001', 1, 'Just now.'));
    expect(await tick(1)).toEqual({ threads: 0, processed: 0, failed: 0 });
    expect(await pending()).toEqual(['chat-1001']);
  });

  it('remembers a chat once it has gone quiet', async () => {
    h.extracts(said({ quote: 'Deck goes to Ana on Friday.', speaker: 'Sara Lindqvist' }));
    await buffer(message('chat-1001', 1, 'Deck goes to Ana on Friday.'));
    expect(await tick(11)).toEqual({ threads: 1, processed: 1, failed: 0 });
    expect((await h.read()).records.map((record) => record.content)).toEqual([
      'Deck goes to Ana on Friday.',
    ]);
    expect(await pending()).toEqual([]);
  });

  it('processes an email on the first tick', async () => {
    await buffer(message('<root@example.test>', 1, 'Review moves to Tuesday.', 'email'));
    expect(await tick(0)).toMatchObject({ threads: 1, processed: 1 });
  });

  it('processes a thread at once when its last message says nothing more is coming', async () => {
    await buffer(message('interview', 1, 'We sell payroll to bakeries.'));
    expect(await tick(0)).toMatchObject({ threads: 0 });
    await buffer({ ...message('interview', 2, 'Forty new clinics.'), endsThread: true });
    expect(await tick(0)).toMatchObject({ threads: 1, processed: 2 });
  });

  it('carries on with the next thread when one fails', async () => {
    h.extractsRaw((input) => {
      if (input.episode.some((line) => line.text.includes('breaks')))
        throw new Error('model unavailable');
      return [];
    });
    await buffer(message('<a@example.test>', 1, 'This one breaks.', 'email'));
    await buffer(message('<b@example.test>', 1, 'This one is fine.', 'email'));
    expect(await tick(0)).toEqual({ threads: 2, processed: 1, failed: 1 });
    expect(await pending()).toEqual(['<a@example.test>']);
  });
});
