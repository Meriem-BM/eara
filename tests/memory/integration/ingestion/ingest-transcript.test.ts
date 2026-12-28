import { EaraError } from '@eara/core';
import { ingestTranscript } from '@memory/ingestion/ingest.ts';
import { withAdmin } from '@support/db.ts';
import { launchDecision, launchMeeting, meeting, said } from '@support/fixtures/conversations.ts';
import { SARA } from '@support/fixtures/people.ts';
import { addContacts, addEntity, addIdentity } from '@support/harnesses/workspace.ts';
import { people, scopeOf, workspaceId, writeHarness } from '@support/harnesses/write.ts';
import { describe, expect, it } from 'vitest';

const rename = (personId: string, name: string) =>
  withAdmin((client) =>
    client.query('UPDATE people SET display_name = $2 WHERE id = $1', [personId, name]),
  );

describe('ingestTranscript', () => {
  it('writes people, the meeting audience, thread, episodes and a sourced record', async () => {
    const h = await writeHarness();
    h.extracts(launchDecision);

    const result = await ingestTranscript(h.deps, scopeOf(people.sara), launchMeeting);

    expect(result).toMatchObject({
      episodes: 1,
      records: { created: 1, duplicates: 0, superseded: 0, contradictions: 0, fulfilled: 0 },
      extractor: 'extract@fake',
      resolver: 'resolve@fake',
    });
    // Jonas spoke without being invited: a contact, and in the audience.
    const jonas = (await h.read()).people.find((person) => person.displayName === 'Jonas');
    expect(jonas?.userId).toBeNull();
    expect(
      (await h.read()).identities.find((identity) => identity.personId === jonas?.id),
    ).toMatchObject({
      kind: 'meeting_name',
      value: 'jonas',
      confidence: 0.5,
    });
    const thread = (await h.read()).threads[0];
    expect(thread?.id).toBe(result.threadId);
    expect(await h.membersOf(thread?.audienceSetId ?? '')).toEqual(
      [people.sara, people.lina, jonas?.id].sort(),
    );

    const [record] = (await h.read()).records;
    const [episode] = (await h.read()).episodes;
    const [source] = (await h.read()).sources;
    expect(record).toMatchObject({
      kind: 'decision',
      assertedBy: people.sara,
      heldBy: null,
      audienceSetId: thread?.audienceSetId,
      version: 1,
      extractor: 'extract@fake',
      saidAt: new Date('2026-11-12T13:00:00Z'),
    });
    expect(record?.embedText).toContain('Date: 2026-11-12');
    expect(episode?.content.slice(source?.charStart ?? 0, source?.charEnd ?? 0)).toBe(
      'We launch on December 1.',
    );
    expect(episode?.meta.turns?.map((turn) => turn.personId)).toEqual([
      people.sara,
      people.lina,
      jonas?.id,
    ]);
  });

  it('gives the extractor the previous episode as context, and attendees including unlisted speakers', async () => {
    const h = await writeHarness();
    const long = meeting('long', [SARA], [['Sara Lindqvist', 'First part.']]);
    long.turns.push({
      speaker: 'Lina Haddad',
      startMs: 200_000,
      endMs: 210_000,
      text: 'Second part.',
    });

    const result = await ingestTranscript(h.deps, scopeOf(people.sara), long);

    expect(result.episodes).toBe(2);
    expect(
      h.extractorCalls.map((call) =>
        call.previousEpisode.map((line) => `${line.speaker}: ${line.text}`),
      ),
    ).toEqual([[], ['Sara Lindqvist: First part.']]);
    expect(h.extractorCalls[0]?.channel).toBe('meeting');
    expect(h.extractorCalls[0]?.participants).toEqual(['Sara Lindqvist', 'Lina Haddad']);
  });

  it('names a speaker known under another meeting name by who they are, so records say Sara', async () => {
    const h = await writeHarness();
    await addIdentity(workspaceId, people.sara, 'meriem', 'meeting_name');
    h.extracts(said({ quote: 'I will send the contract.', speaker: 'Sara Lindqvist' }));

    const result = await ingestTranscript(
      h.deps,
      scopeOf(people.sara),
      meeting('alias', [], [['Meriem', 'I will send the contract.']]),
    );

    expect(h.extractorCalls[0]?.participants).toEqual(['Sara Lindqvist']);
    expect(h.extractorCalls[0]?.episode.map((line) => line.speaker)).toEqual(['Sara Lindqvist']);
    expect(result.records.created).toBe(1);
    expect((await h.read()).records[0]?.assertedBy).toBe(people.sara);
    expect((await h.read()).people.map((person) => person.displayName)).not.toContain('Meriem');
  });

  it('does nothing when the same meeting is ingested again', async () => {
    const h = await writeHarness();
    h.extracts(launchDecision);
    const first = await ingestTranscript(h.deps, scopeOf(people.sara), launchMeeting);
    const second = await ingestTranscript(h.deps, scopeOf(people.lina), launchMeeting);

    expect(second).toMatchObject({
      threadId: first.threadId,
      episodes: 0,
      records: { created: 0 },
    });
    expect([
      h.extractorCalls.length,
      (await h.read()).records.length,
      (await h.read()).threads.length,
    ]).toEqual([1, 1, 1]);
  });

  it('refuses contacts and unknown people, and writes nothing', async () => {
    const h = await writeHarness();
    await ingestTranscript(h.deps, scopeOf(people.sara), launchMeeting);
    const jonas = (await h.read()).people.find((person) => person.displayName === 'Jonas');
    const other = meeting('other', [SARA], [['Sara Lindqvist', 'Hi.']]);

    for (const personId of [jonas?.id ?? '', '00000000-0000-4000-8000-00000000beef']) {
      const attempt = ingestTranscript(h.deps, scopeOf(personId), other);
      await expect(attempt).rejects.toBeInstanceOf(EaraError);
      await expect(attempt).rejects.toMatchObject({ code: 'forbidden' });
    }
    expect((await h.read()).threads).toHaveLength(1);
  });

  it('saves nothing when a step fails halfway', async () => {
    const h = await writeHarness();
    h.extracts(
      launchDecision,
      said({ quote: 'We launch on January 20.', speaker: 'Sara Lindqvist' }),
    );
    await ingestTranscript(h.deps, scopeOf(people.sara), launchMeeting);
    h.resolves(() => {
      throw new Error('resolver timed out');
    });
    const before = await h.read();

    const second = meeting(
      'weekly-11-19',
      [SARA],
      [
        ['Sara Lindqvist', 'We launch on January 20.'],
        ['Priya', 'Ok.'],
      ],
    );
    await expect(ingestTranscript(h.deps, scopeOf(people.sara), second)).rejects.toThrow(
      'resolver timed out',
    );
    expect(await h.read()).toEqual(before);
  });

  it('drops extracted records that fail the post-checks', async () => {
    const h = await writeHarness();
    h.extractsRaw(() => [
      said({ quote: 'We launch on December 2.', speaker: 'Sara Lindqvist' }),
      said({ quote: 'We launch on December 1.', speaker: 'Nobody' }),
      said({ quote: 'Agreed.', speaker: 'Lina Haddad', confidence: 0.2 }),
    ]);
    const result = await ingestTranscript(h.deps, scopeOf(people.sara), launchMeeting);
    expect([result.records.created, (await h.read()).records.length]).toEqual([0, 0]);
  });
});

describe('ingestTranscript: people', () => {
  it('matches an attendee by email before name', async () => {
    const h = await writeHarness();
    await ingestTranscript(
      h.deps,
      scopeOf(people.sara),
      meeting(
        'm',
        [{ name: 'S. Lindqvist', email: 'sara@fernway.test' }],
        [['S. Lindqvist', 'Hello.']],
      ),
    );
    const thread = (await h.read()).threads[0];
    expect(await h.membersOf(thread?.audienceSetId ?? '')).toEqual([people.sara]);
    expect((await h.read()).people).toHaveLength(3);
  });

  it("a guest with a member's name and another email is someone else", async () => {
    const h = await writeHarness();
    await addIdentity(workspaceId, people.lina, 'lina@fernway.test');
    const guest = { name: 'Lina Haddad', email: 'lina@client.example' };
    await ingestTranscript(
      h.deps,
      scopeOf(people.sara),
      meeting('with-guest', [SARA, guest], [[guest.name, 'Our offer is not public.']]),
    );
    const viewers = await h.membersOf((await h.read()).threads[0]?.audienceSetId ?? '');
    expect(viewers).toHaveLength(2);
    expect(viewers).not.toContain(people.lina);

    // The guest is known by their email from now on.
    await ingestTranscript(
      h.deps,
      scopeOf(people.sara),
      meeting('with-guest-again', [SARA, guest], [[guest.name, 'Hello again.']]),
    );
    expect((await h.read()).people).toHaveLength(4);
  });

  it('creates a contact instead of guessing between two people with the same name', async () => {
    const h = await writeHarness();
    const alex = (n: number) => ({ id: `00000000-0000-4000-8000-0000000000b${n}`, name: 'Alex' });
    await addContacts(workspaceId, [alex(1), alex(2)]);

    await ingestTranscript(
      h.deps,
      scopeOf(people.sara),
      meeting('m', [SARA, { name: 'Alex' }], [['Alex', 'Hi.']]),
    );

    const members = await h.membersOf((await h.read()).threads[0]?.audienceSetId ?? '');
    expect(members).not.toContain(alex(1).id);
    expect(members).not.toContain(alex(2).id);
    expect((await h.read()).people.filter((person) => person.displayName === 'Alex')).toHaveLength(
      3,
    );
  });

  it('keeps two people we know by the same name apart, each found by their email', async () => {
    const h = await writeHarness();
    await rename(people.sara, 'Alex');
    await rename(people.lina, 'Alex');
    await addIdentity(workspaceId, people.lina, 'lina@fernway.test');
    const quote = 'I take the catering.';
    h.extracts(said({ quote, speaker: 'Alex P.' }));

    await ingestTranscript(
      h.deps,
      scopeOf(people.sara),
      meeting(
        'm',
        [
          { name: 'Alex K.', email: 'sara@fernway.test' },
          { name: 'Alex P.', email: 'lina@fernway.test' },
        ],
        [['Alex P.', quote]],
      ),
    );

    const { threads, records } = await h.read();
    expect(await h.membersOf(threads[0]?.audienceSetId ?? '')).toEqual(
      [people.sara, people.lina].sort(),
    );
    expect(records[0]?.assertedBy).toBe(people.lina);
  });

  it('does not show a meeting to a member heard under a name that is also a colleague’s', async () => {
    const h = await writeHarness();
    await rename(people.lina, 'Alex');
    // Someone heard as "Alex" turned out to be Sara.
    await addIdentity(workspaceId, people.sara, 'alex', 'meeting_name');

    await ingestTranscript(
      h.deps,
      scopeOf(people.omar),
      meeting('m', [{ name: 'Alex' }], [['Alex', 'Between us.']]),
    );

    const viewers = await h.membersOf((await h.read()).threads[0]?.audienceSetId ?? '');
    expect(viewers).not.toContain(people.sara);
    expect(viewers).not.toContain(people.lina);
  });
});

describe('ingestTranscript: entities', () => {
  it('maps names and aliases to existing entities, ignoring case, and creates unknown ones once', async () => {
    const h = await writeHarness();
    await addEntity(workspaceId, {
      id: '00000000-0000-4000-8000-0000000000c1',
      kind: 'client',
      name: 'Fernway',
      aliases: ['FW'],
    });
    h.extracts(
      said({
        quote: 'We launch on December 1.',
        speaker: 'Sara Lindqvist',
        entities: [
          { name: 'fw', kind: 'client' },
          { name: 'Payments', kind: 'project' },
        ],
      }),
      said({
        quote: 'Fernway is happy with that.',
        speaker: 'Jonas',
        kind: 'claim',
        entities: [
          { name: 'FERNWAY', kind: 'client' },
          { name: 'payments', kind: 'project' },
        ],
      }),
    );

    await ingestTranscript(h.deps, scopeOf(people.sara), launchMeeting);

    expect((await h.read()).entities.map((entity) => entity.canonicalName)).toEqual([
      'Fernway',
      'Payments',
    ]);
    const [first, second] = (await h.read()).records;
    expect(first?.entityIds).toEqual(second?.entityIds);
    expect(first?.entityIds).toContain('00000000-0000-4000-8000-0000000000c1');
  });
});
