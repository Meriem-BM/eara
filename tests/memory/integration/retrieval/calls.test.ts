import { createMemoryReader } from '@eara/memory';
import { deleteThread } from '@memory/consolidation/forgetting/conversation.ts';
import { ingestTranscript } from '@memory/ingestion/ingest.ts';
import { meeting } from '@support/fixtures/conversations.ts';
import { LINA, OMAR, SARA } from '@support/fixtures/people.ts';
import { readHarness } from '@support/harnesses/read.ts';
import { makeOwner } from '@support/harnesses/workspace.ts';
import { people, scopeOf } from '@support/harnesses/write.ts';
import { expect, it } from 'vitest';

const JONAS = { name: 'Jonas Berg', email: 'jonas@client.test' };

/** One internal meeting, and one Sara and Omar had with Jonas a week later. */
async function twoMeetings() {
  const h = await readHarness();
  const save = (...given: Parameters<typeof meeting>) =>
    ingestTranscript(h.deps, scopeOf(people.sara), meeting(...given));
  await save('internal', [SARA, LINA], [[SARA.name, 'Jonas may leave us.']]);
  const { threadId } = await save(
    'client',
    [SARA, OMAR, JONAS],
    [
      [SARA.name, 'We can start in March.'],
      [JONAS.name, 'March works.'],
      ['Eara', 'I am taking notes.'],
    ],
    '2026-11-19T13:00:00Z',
  );
  return { h, save, threadId, reader: createMemoryReader(h.readDeps) };
}

it('lists the calls with someone from outside, and who was on which side', async () => {
  const { reader, threadId } = await twoMeetings();
  expect(await reader.callsWithGuests(scopeOf(people.sara))).toEqual([
    {
      threadId,
      title: 'Fernway weekly',
      startedAt: new Date('2026-11-19T13:00:00Z'),
      guests: [JONAS.name],
      team: [SARA.name],
      askerSpoke: true,
    },
  ]);
  // Omar was there and said nothing.
  expect(await reader.callsWithGuests(scopeOf(people.omar))).toMatchObject([{ askerSpoke: false }]);
});

it.each(['Lina', 'Lina H.', 'lina haddad'])(
  'never takes a teammate called "%s" for a guest',
  async (name) => {
    const { save, reader } = await twoMeetings();
    await save('short-name', [SARA, { name }], [[name, 'Hi.']], '2026-11-20T13:00:00Z');
    expect(await reader.callsWithGuests(scopeOf(people.sara))).toHaveLength(1);
  },
);

it('reads a call in order, and nothing from any other', async () => {
  const { reader, threadId } = await twoMeetings();
  const call = await reader.callTranscript(scopeOf(people.sara), threadId);
  expect(call?.lines).toEqual([
    { speaker: SARA.name, text: 'We can start in March.' },
    { speaker: JONAS.name, text: 'March works.' },
    { speaker: 'Eara', text: 'I am taking notes.' },
  ]);
  expect(call?.episodeIds).toHaveLength(1);
});

it('shows a call to nobody who was not part of it, and not after it was forgotten', async () => {
  const { h, reader, threadId } = await twoMeetings();
  expect(await reader.callsWithGuests(scopeOf(people.lina))).toEqual([]);
  expect(await reader.callTranscript(scopeOf(people.lina), threadId)).toBeNull();

  await makeOwner(people.sara);
  await deleteThread(h.deps, scopeOf(people.sara), threadId);
  expect(await reader.callsWithGuests(scopeOf(people.sara))).toEqual([]);
  expect(await reader.callTranscript(scopeOf(people.sara), threadId)).toBeNull();
});
