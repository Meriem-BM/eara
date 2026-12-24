import { ingestConversation } from '@memory/ingestion/ingest.ts';
import { searchReceipts } from '@memory/retrieval/search/search.ts';
import { chat, said } from '@support/fixtures/conversations.ts';
import { readHarness } from '@support/harnesses/read.ts';
import { addContacts, addIdentity } from '@support/harnesses/workspace.ts';
import {
  people,
  scopeOf,
  type WriteHarness,
  workspaceId,
  writeHarness,
} from '@support/harnesses/write.ts';
import { plan } from '@support/mocks/models.ts';
import { testUuid } from '@support/mocks/runtime.ts';
import { beforeEach, describe, expect, it } from 'vitest';

// Chats and emails go through the same steps as meetings, with two differences:
// a thread grows batch by batch, and the audience is exactly who the channel says.

const sara = { name: 'Sara Lindqvist', telegram: '1001' };
const lina = { name: 'Lina Haddad', telegram: '1002' };
const omar = { name: 'Omar Said', telegram: '1003' };

/** Each member linked their Telegram account, as /start does. */
const linkTelegram = async () => {
  await addIdentity(workspaceId, people.sara, sara.telegram, 'telegram');
  await addIdentity(workspaceId, people.lina, lina.telegram, 'telegram');
  await addIdentity(workspaceId, people.omar, omar.telegram, 'telegram');
};

let h: WriteHarness;
beforeEach(async () => {
  h = await writeHarness();
  await linkTelegram();
});

const ingest = (input: Parameters<typeof ingestConversation>[2], as = people.sara) =>
  ingestConversation(h.deps, scopeOf(as), input);

describe('a new chat', () => {
  it('becomes a thread whose episodes carry no meeting offsets', async () => {
    h.extracts(said({ quote: 'I will send Ana the deck on Friday.', speaker: 'Sara Lindqvist' }));
    const result = await ingest(
      chat('chat-1001', [sara], [[sara, 'I will send Ana the deck on Friday.', 0]]),
    );
    const rows = await h.read();
    expect(rows.threads).toMatchObject([
      { id: result.threadId, channel: 'telegram', externalId: 'chat-1001' },
    ]);
    expect(rows.episodes.map((e) => [e.channel, e.startMs, e.endMs, e.occurredAt])).toEqual([
      ['telegram', null, null, new Date('2026-12-01T09:00:00Z')],
    ]);
    expect(result.records.created).toBe(1);
  });
});

describe('a secret in a chat', () => {
  it('a pasted password never reaches memory', async () => {
    // A character no one sees inside it doesn't hide it.
    const line =
      'my pass\u200Bword: hun\u200Bter2\u{E0062}\u{E0075}\u{E0079} and card 4111 1111 1111 1111';
    const kept = 'my password: [removed: password] and card [removed: card]';
    h.extracts(said({ quote: kept, speaker: 'Sara Lindqvist' }));
    const result = await ingest(chat('chat-secret', [sara], [[sara, line, 0]]));
    const stored = JSON.stringify(await h.read());
    expect(stored).not.toContain('hunter2');
    expect(stored).not.toContain('4111');
    expect(JSON.stringify(h.extractorCalls)).not.toContain('hunter2');
    expect(stored).toContain(kept);
    expect(result).toMatchObject({ redacted: 2, records: { created: 1 } });
  });
});

describe('a chat that grows', () => {
  it('extracts only the new messages, with the last stored episode as context', async () => {
    await ingest(chat('chat-1001', [sara], [[sara, 'Budget review is on Monday.', 0]]));
    await ingest(chat('chat-1001', [sara], [[sara, 'Moved it to Tuesday.', 20]], 2));
    const second = h.extractorCalls[1];
    expect(second?.episode.map((line) => line.text)).toEqual(['Moved it to Tuesday.']);
    expect(second?.previousEpisode).toEqual([
      {
        at: new Date('2026-12-01T09:00:00Z'),
        speaker: 'Sara Lindqvist',
        text: 'Budget review is on Monday.',
      },
    ]);
    expect((await h.read()).threads).toHaveLength(1);
  });

  it('keeps the same words said twice as two episodes', async () => {
    await ingest(chat('chat-1001', [sara], [[sara, 'ok', 0]]));
    await ingest(chat('chat-1001', [sara], [[sara, 'ok', 30]], 2));
    expect((await h.read()).episodes).toHaveLength(2);
  });

  it('stores a batch long after the thread started', async () => {
    await ingest(chat('chat-1001', [sara], [[sara, 'first note', 0]]));
    const later = chat('chat-1001', [sara], [[sara, 'two months on', 0]], 2);
    const message = later.messages[0];
    if (message === undefined) throw new Error('no message');
    message.at = '2027-02-01T09:00:00Z';
    await ingest(later);
    expect((await h.read()).episodes).toHaveLength(2);
  });
});

describe('who can see it', () => {
  it('keeps a forwarded message from a member private to the one who forwarded it', async () => {
    const r = await readHarness();
    await linkTelegram();
    r.extracts(said({ quote: 'The vendor contract renews in March.', speaker: 'Lina Haddad' }));
    await ingestConversation(
      r.deps,
      scopeOf(people.sara),
      chat(
        'chat-1001',
        [sara],
        [[{ name: 'Lina Haddad' }, 'The vendor contract renews in March.', 0]],
      ),
    );
    const [record] = (await r.read()).records;
    expect(await r.membersOf(record?.audienceSetId ?? '')).toEqual([people.sara]);

    const search = plan('vendor contract');
    expect(await searchReceipts(r.readDeps, scopeOf(people.sara), search)).not.toEqual([]);
    expect(await searchReceipts(r.readDeps, scopeOf(people.lina), search)).toEqual([]);
  });

  it('shows a member who joins a group only what came after', async () => {
    h.extracts(
      said({ quote: 'We hire a designer in January.', speaker: 'Sara Lindqvist' }),
      said({ quote: 'Offsite is in Lisbon.', speaker: 'Omar Said' }),
    );
    await ingest(chat('group-1', [sara, lina], [[sara, 'We hire a designer in January.', 0]]));
    await ingest(chat('group-1', [sara, lina, omar], [[omar, 'Offsite is in Lisbon.', 30]], 2));
    const rows = await h.read();
    const audienceOf = async (content: string) =>
      h.membersOf(
        rows.records.find((record) => record.content.includes(content))?.audienceSetId ?? '',
      );
    expect(await audienceOf('designer')).toEqual([people.sara, people.lina].toSorted());
    expect(await audienceOf('Lisbon')).toEqual([people.sara, people.lina, people.omar].toSorted());
    expect(await h.membersOf(rows.threads[0]?.audienceSetId ?? '')).toEqual(
      [people.sara, people.lina, people.omar].toSorted(),
    );
  });
});

describe('the member it came in through', () => {
  it('can always see it, even when the source does not name them', async () => {
    h.extracts(said({ quote: 'Omar signs on Friday.', speaker: 'Omar Said' }));
    await ingest(chat('group-1', [omar], [[omar, 'Omar signs on Friday.', 0]]), people.lina);
    const [record] = (await h.read()).records;
    expect(await h.membersOf(record?.audienceSetId ?? '')).toEqual(
      [people.lina, people.omar].toSorted(),
    );
  });
});

describe('a group, where the channel only knows who wrote', () => {
  it('lets everyone seen in the group so far see what comes next', async () => {
    h.extracts(said({ quote: 'Offsite is in Lisbon.', speaker: 'Omar Said' }));
    await ingest(chat('group-1', [sara, lina], [[sara, 'Morning all.', 0]]));
    await ingest({
      ...chat('group-1', [omar], [[omar, 'Offsite is in Lisbon.', 30]], 2),
      keepEarlierAudience: true,
    });
    const [record] = (await h.read()).records;
    expect(await h.membersOf(record?.audienceSetId ?? '')).toEqual(
      [people.sara, people.lina, people.omar].toSorted(),
    );
  });
});

describe('people', () => {
  it('matches an email sender to the person with that address', async () => {
    await ingest({
      channel: 'email',
      externalId: '<root@example.test>',
      title: 'Budget review',
      audience: [{ name: 'Sara L.', handles: [{ kind: 'email', value: 'sara@fernway.test' }] }],
      messages: [
        {
          externalId: '<root@example.test>',
          sender: { name: 'Sara L.', handles: [{ kind: 'email', value: 'sara@fernway.test' }] },
          at: '2026-12-01T09:00:00Z',
          text: 'Review moves to Tuesday.',
        },
      ],
    });
    const rows = await h.read();
    expect(rows.people).toHaveLength(3);
    expect(rows.episodes[0]?.authorId).toBe(people.sara);
  });

  it('never matches a sender by name alone', async () => {
    await ingest(chat('chat-1001', [sara], [[{ name: 'Lina Haddad' }, 'Forwarded words.', 0]]));
    const rows = await h.read();
    expect(rows.people.map((person) => person.displayName).toSorted()).toEqual([
      'Lina Haddad',
      'Lina Haddad',
      'Omar Said',
      'Sara Lindqvist',
    ]);
  });
});

describe('a conversation shared with the company', () => {
  it('is seen by every member, while a private note stays private', async () => {
    const contact = testUuid(0xa9);
    await addContacts(workspaceId, [{ id: contact, name: 'Ana Costa' }]);
    h.extracts(
      said({ quote: 'We sell payroll software to small firms.', speaker: 'Sara Lindqvist' }),
      said({ quote: 'I might leave in March.', speaker: 'Sara Lindqvist' }),
    );
    await ingest({
      ...chat('interview-1', [sara], [[sara, 'We sell payroll software to small firms.', 0]]),
      sharedWithCompany: true,
    });
    await ingest(chat('chat-1001', [sara], [[sara, 'I might leave in March.', 5]]));

    const rows = await h.read();
    const audienceOf = (content: string) =>
      h.membersOf(
        rows.records.find((record) => record.content.includes(content))?.audienceSetId ?? '',
      );
    expect(await audienceOf('payroll')).toEqual([people.sara, people.lina, people.omar].toSorted());
    expect(await audienceOf('leave in March')).toEqual([people.sara]);
    const shared = (externalId: string) =>
      rows.threads.find((thread) => thread.externalId === externalId)?.sharedWithCompany;
    expect(shared('interview-1')).toBe(true);
    expect(shared('chat-1001')).toBe(false);
  });
});
