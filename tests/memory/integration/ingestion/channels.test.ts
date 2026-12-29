import type { InboundMessage } from '@eara/core';
import { drainThread } from '@memory/ingestion/inbox/drain.ts';
import { linkChannel } from '@memory/ingestion/inbox/link.ts';
import { bufferMessage } from '@memory/ingestion/inbox/messages.ts';
import { withOwner } from '@support/db.ts';
import { said } from '@support/fixtures/conversations.ts';
import { addContacts, addIdentity, removeLogin } from '@support/harnesses/workspace.ts';
import {
  people,
  scopeOf,
  type WriteHarness,
  workspaceId,
  writeHarness,
} from '@support/harnesses/write.ts';
import { testUuid } from '@support/mocks/runtime.ts';
import { sql } from 'kysely';
import { beforeEach, describe, expect, it } from 'vitest';

// How chat and email reach memory: a member links a chat or an address, messages wait
// in the buffer, and the worker drains a thread in one batch.

const sara = { name: 'Sara Lindqvist', handles: [{ kind: 'telegram' as const, value: '1001' }] };

let h: WriteHarness;
let connectionId: string;
beforeEach(async () => {
  h = await writeHarness();
  ({ connectionId } = await linkChannel(h.deps, scopeOf(people.sara), {
    channel: 'telegram',
    externalRef: 'chat-1001',
    identity: { kind: 'telegram', value: '1001' },
  }));
});

const connection = () => ({ connectionId, workspaceId, ownerId: people.sara });
const thread = (threadExternalId = 'chat-1001') => ({ ...connection(), threadExternalId });

const note = (
  n: number,
  text: string,
  channel: 'telegram' | 'email' = 'telegram',
): InboundMessage => ({
  channel,
  threadExternalId: channel === 'email' ? '<root@example.test>' : 'chat-1001',
  title: channel === 'email' ? 'Budget review' : 'Notes to Eara',
  audience: [sara],
  message: {
    externalId: channel === 'email' ? `<m${n}@example.test>` : `chat-1001:${n}`,
    sender: sara,
    at: new Date(Date.UTC(2026, 11, 1, 9, n)).toISOString(),
    text,
  },
});

const statuses = () =>
  withOwner(async (db) =>
    (
      await sql<{ status: string; attempts: number }>`
        SELECT status, attempts FROM inbound_messages WHERE workspace_id = ${workspaceId}
        ORDER BY received_at, id`.execute(db)
    ).rows.map((row) => `${row.status}/${row.attempts}`),
  );

const connections = () =>
  withOwner(
    async (db) =>
      (
        await sql<{ owner_id: string; status: string }>`
        SELECT owner_id, status FROM connections WHERE workspace_id = ${workspaceId}
        ORDER BY created_at, id`.execute(db)
      ).rows,
  );

const MINUTE = 60_000;

describe('buffering and draining', () => {
  it('keeps a message with characters the database refuses', async () => {
    const broken = note(1, 'Launch is\u0000 on May 4 \uD83D');
    expect(await bufferMessage(h.deps, connection(), broken)).toBe('buffered');
    const retitled = { ...note(2, 'ok'), title: 'Notes\u0000 to Eara' };
    expect(await bufferMessage(h.deps, connection(), retitled)).toBe('buffered');
  });

  it('a secret in a message is out before the message is kept', async () => {
    await bufferMessage(h.deps, connection(), note(1, 'wifi password: Tr0ub4dor&3'));
    const payloads = await withOwner(async (db) =>
      JSON.stringify(
        (
          await sql`SELECT payload FROM inbound_messages WHERE workspace_id = ${workspaceId}`.execute(
            db,
          )
        ).rows,
      ),
    );
    expect(payloads).not.toContain('Tr0ub4dor');
    expect(payloads).toContain('wifi password: [removed: password]');
  });

  it('extracts a message once, however often it was delivered', async () => {
    expect(await bufferMessage(h.deps, connection(), note(1, 'Deck goes to Ana on Friday.'))).toBe(
      'buffered',
    );
    expect(await bufferMessage(h.deps, connection(), note(1, 'Deck goes to Ana on Friday.'))).toBe(
      'duplicate',
    );
    await drainThread(h.deps, thread());
    expect(h.extractorCalls).toHaveLength(1);
    expect(h.extractorCalls[0]?.episode.map((line) => line.text)).toEqual([
      'Deck goes to Ana on Friday.',
    ]);
    expect(await statuses()).toEqual(['processed/1']);
  });

  it('a crash while saving leaves nothing half saved, and the messages go in once', async () => {
    await bufferMessage(h.deps, connection(), note(1, 'Deck goes to Ana on Friday.'));
    const { systemStore } = h.deps;
    let crashed = false;
    const crashing: typeof h.deps = {
      ...h.deps,
      systemStore: {
        withSystemScope: (id, fn) =>
          systemStore.withSystemScope(id, (tx) =>
            fn({
              ...tx,
              insertEpisodes: async (episodes) => {
                const inserted = await tx.insertEpisodes(episodes);
                if (crashed) return inserted;
                crashed = true;
                throw new Error('connection lost');
              },
            }),
          ),
      },
    };
    await expect(drainThread(crashing, thread())).rejects.toThrow('connection lost');
    expect((await h.read()).episodes).toHaveLength(0);
    expect(await statuses()).toEqual(['pending/1']);

    h.clock.advanceMs(MINUTE);
    expect(await drainThread(h.deps, thread())).toEqual({ processed: 1 });
    expect((await h.read()).episodes).toHaveLength(1);
  });

  it('messages being saved are left alone by another worker', async () => {
    await bufferMessage(h.deps, connection(), note(1, 'Deck goes to Ana on Friday.'));
    const { extractor } = h.deps;
    let other: { processed: number } | null = null;
    const slow: typeof h.deps = {
      ...h.deps,
      extractor: {
        version: extractor.version,
        extract: async (input) => {
          other = await drainThread(h.deps, thread());
          return extractor.extract(input);
        },
      },
    };
    expect(await drainThread(slow, thread())).toEqual({ processed: 1 });
    expect(other).toEqual({ processed: 0 });
    expect(h.extractorCalls).toHaveLength(1);
  });

  it('messages of a worker that stopped are taken over, and saved once even if it comes back', async () => {
    await bufferMessage(h.deps, connection(), note(1, 'Deck goes to Ana on Friday.'));
    const { extractor } = h.deps;
    let comeBack = () => {};
    const stopped = new Promise<void>((resolve) => {
      comeBack = resolve;
    });
    let started = () => {};
    const reading = new Promise<void>((resolve) => {
      started = resolve;
    });
    const first = drainThread(
      {
        ...h.deps,
        extractor: {
          version: extractor.version,
          extract: async (input) => {
            started();
            await stopped;
            return extractor.extract(input);
          },
        },
      },
      thread(),
    );
    await reading;
    h.clock.advanceMs(15 * MINUTE);
    const second = await drainThread(h.deps, thread());
    comeBack();

    await expect(first).rejects.toThrow('processed meanwhile');
    expect(second).toEqual({ processed: 1 });
    expect((await h.read()).episodes).toHaveLength(1);
    expect(await statuses()).toEqual(['processed/1']);
  });

  it("messages past the day's limit wait until the next day", async () => {
    const limited = { ...h.deps, messagesPerDay: 1 };
    await bufferMessage(h.deps, connection(), note(1, 'First.'));
    expect(await drainThread(limited, thread())).toEqual({ processed: 1 });
    await bufferMessage(h.deps, connection(), note(2, 'Second.'));
    expect(await drainThread(limited, thread())).toEqual({ processed: 0 });
    expect(await statuses()).toEqual(['processed/1', 'pending/0']);

    h.clock.advanceMs(24 * 60 * MINUTE);
    expect(await drainThread(limited, thread())).toEqual({ processed: 1 });
  });

  it('turns a buffered email into its own episode', async () => {
    await bufferMessage(h.deps, connection(), note(1, 'Review moves to Tuesday.', 'email'));
    await drainThread(h.deps, thread('<root@example.test>'));
    const rows = await h.read();
    expect(rows.threads.map((t) => t.channel)).toEqual(['email']);
    expect(rows.episodes).toHaveLength(1);
  });

  it('keeps trying messages that failed, waiting longer each time, until they get through', async () => {
    await bufferMessage(h.deps, connection(), note(1, 'Something.'));
    h.extractsRaw(() => {
      throw new Error('model unavailable');
    });
    for (const wait of [30_000, 2 * MINUTE, 10 * MINUTE, 60 * MINUTE, 6 * 60 * MINUTE]) {
      await expect(drainThread(h.deps, thread())).rejects.toThrow('model unavailable');
      h.clock.advanceMs(wait - 1);
      expect(await drainThread(h.deps, thread())).toEqual({ processed: 0 });
      h.clock.advanceMs(1);
    }
    h.extracts();
    expect(await drainThread(h.deps, thread())).toEqual({ processed: 1 });
    expect(await statuses()).toEqual(['processed/6']);
  });

  it('new messages go ahead of ones waiting for another try', async () => {
    await bufferMessage(h.deps, connection(), note(1, 'First.'));
    h.extractsRaw(() => {
      throw new Error('model unavailable');
    });
    await expect(drainThread(h.deps, thread())).rejects.toThrow('model unavailable');
    h.extracts();
    await bufferMessage(h.deps, connection(), note(2, 'Second.'));
    expect(await drainThread(h.deps, thread())).toEqual({ processed: 1 });
    expect(await statuses()).toEqual(['pending/1', 'processed/1']);
  });

  it('after a few failures messages are tried one by one, so a bad one holds back no other', async () => {
    await bufferMessage(h.deps, connection(), note(1, 'Bad.'));
    await bufferMessage(h.deps, connection(), note(2, 'Good.'));
    h.extractsRaw((input) => {
      if (input.episode.some((line) => line.text === 'Bad.')) throw new Error('unreadable');
      return [];
    });
    for (let tries = 0; tries < 4; tries += 1) {
      await expect(drainThread(h.deps, thread())).rejects.toThrow('unreadable');
      h.clock.advanceMs(24 * 60 * MINUTE);
    }
    await expect(drainThread(h.deps, thread())).rejects.toThrow('unreadable');
    expect(await drainThread(h.deps, thread())).toEqual({ processed: 1 });
    expect(await statuses()).toEqual(['pending/5', 'processed/5']);
  });

  it('a retried group message is not shown to someone who only joined later', async () => {
    const omar = { name: 'Omar Said', handles: [{ kind: 'telegram' as const, value: '1003' }] };
    const inGroup = (n: number, who: typeof omar, text: string): InboundMessage => ({
      ...note(n, text),
      audience: [who],
      keepEarlierAudience: true,
      message: { ...note(n, text).message, sender: who },
    });
    await bufferMessage(h.deps, connection(), inGroup(1, sara, 'We are letting a supplier go.'));
    h.extractsRaw(() => {
      throw new Error('model unavailable');
    });
    await expect(drainThread(h.deps, thread())).rejects.toThrow('model unavailable');
    h.extracts();
    h.clock.advanceMs(24 * 60 * MINUTE);
    await bufferMessage(h.deps, connection(), inGroup(2, omar, 'Hi, I just joined.'));
    await drainThread(h.deps, thread());
    await drainThread(h.deps, thread());

    const { episodes } = await h.read();
    const about = (text: string) => episodes.find((episode) => episode.content.includes(text));
    const early = await h.membersOf(about('supplier')?.audienceSetId ?? '');
    const late = await h.membersOf(about('joined')?.audienceSetId ?? '');
    expect(early).toEqual([people.sara]);
    expect(late).toHaveLength(2);
  });

  const known = (name: string, value: string) => ({
    name,
    handles: [{ kind: 'telegram' as const, value }],
  });
  const viewersOf = async (text: string) => {
    const episode = (await h.read()).episodes.find(({ content }) => content.includes(text));
    return h.membersOf(episode?.audienceSetId ?? '');
  };

  it('messages read together are each shown only to the people they were sent to', async () => {
    await addIdentity(workspaceId, people.lina, '1002', 'telegram');
    await addIdentity(workspaceId, people.omar, '1003', 'telegram');
    const lina = known('Lina Haddad', '1002');
    const omar = known('Omar Said', '1003');
    await bufferMessage(h.deps, connection(), {
      ...note(1, 'Omar is not getting the raise.', 'email'),
      audience: [sara, lina],
    });
    await bufferMessage(h.deps, connection(), {
      ...note(2, 'Can you send the deck?', 'email'),
      audience: [sara, omar],
    });

    expect(await drainThread(h.deps, thread('<root@example.test>'))).toEqual({ processed: 2 });

    expect(await viewersOf('raise')).toEqual([people.sara, people.lina].toSorted());
    expect(await viewersOf('deck')).toEqual([people.sara, people.omar].toSorted());
    // What Omar can't see isn't read as context for a memory he can see.
    expect(h.extractorCalls[1]?.previousEpisode).toEqual([]);
  });

  it('everyone who wrote in a group can see what was read together', async () => {
    await addIdentity(workspaceId, people.lina, '1002', 'telegram');
    await addIdentity(workspaceId, people.omar, '1003', 'telegram');
    for (const [n, who] of [known('Lina Haddad', '1002'), known('Omar Said', '1003')].entries()) {
      const written = note(n, `Message ${n}`);
      await bufferMessage(h.deps, connection(), {
        ...written,
        audience: [who],
        keepEarlierAudience: true,
        message: { ...written.message, sender: who },
      });
    }

    await drainThread(h.deps, thread());

    expect(await viewersOf('Message 0')).toEqual(
      [people.sara, people.lina, people.omar].toSorted(),
    );
  });

  it('records what was said in the batch', async () => {
    h.extracts(said({ quote: 'Deck goes to Ana on Friday.', speaker: 'Sara Lindqvist' }));
    await bufferMessage(h.deps, connection(), note(1, 'Deck goes to Ana on Friday.'));
    await bufferMessage(h.deps, connection(), note(2, 'And the budget on Monday.'));
    const result = await drainThread(h.deps, thread());
    expect(result).toEqual({ processed: 2 });
    expect((await h.read()).records.map((record) => record.content)).toEqual([
      'Deck goes to Ana on Friday.',
    ]);
  });
});

describe('linking', () => {
  it('moves a chat to whoever linked it last', async () => {
    await linkChannel(h.deps, scopeOf(people.lina), {
      channel: 'telegram',
      externalRef: 'chat-1001',
    });
    expect(await connections()).toEqual([
      { owner_id: people.sara, status: 'replaced' },
      { owner_id: people.lina, status: 'active' },
    ]);
  });

  it('refuses someone who is not a member', async () => {
    await removeLogin(people.lina);
    await expect(
      linkChannel(h.deps, scopeOf(people.lina), { channel: 'telegram', externalRef: 'chat-2' }),
    ).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('takes a Telegram id over from a contact made before the member linked', async () => {
    const contact = testUuid(0xc1);
    await addContacts(workspaceId, [{ id: contact, name: 'Lina H' }]);
    await withOwner((db) =>
      sql`INSERT INTO identities (workspace_id, person_id, kind, value, confidence)
          VALUES (${workspaceId}, ${contact}, 'telegram', '1002', 0.8)`.execute(db),
    );
    await linkChannel(h.deps, scopeOf(people.lina), {
      channel: 'telegram',
      externalRef: 'chat-1002',
      identity: { kind: 'telegram', value: '1002' },
    });
    const owners = (await h.read()).identities.filter((i) => i.value === '1002');
    expect(owners).toEqual([
      { personId: people.lina, kind: 'telegram', value: '1002', confidence: 1 },
    ]);
  });

  it('refuses a Telegram id another member already holds', async () => {
    await expect(
      linkChannel(h.deps, scopeOf(people.lina), {
        channel: 'telegram',
        externalRef: 'chat-1001',
        identity: { kind: 'telegram', value: '1001' },
      }),
    ).rejects.toMatchObject({ code: 'conflict' });
    expect((await connections()).map((c) => c.status)).toEqual(['active']);
  });
  it("refuses a second Telegram account on a member's link, so a seen code can't be reused", async () => {
    await expect(
      linkChannel(h.deps, scopeOf(people.sara), {
        channel: 'telegram',
        externalRef: 'chat-1009',
        identity: { kind: 'telegram', value: '1009' },
      }),
    ).rejects.toMatchObject({ code: 'conflict' });
    expect((await h.read()).identities.filter((i) => i.value === '1009')).toEqual([]);
    expect((await connections()).map((c) => c.status)).toEqual(['active']);
  });
});
