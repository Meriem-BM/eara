import type { PersonHere, Scope } from '@eara/core';
import type { MemoryReader } from '@eara/memory';
import { createRoom } from '@voice-app/session/room/room.ts';
import { expect, it } from 'vitest';

// A typed name proves nothing, so memory waits until whoever brought Eara says who is here.

const NOW = new Date('2026-12-12T10:00:00Z');
const SARA = { id: '1', name: 'Sara', email: null };
const OMAR = { id: '2', name: 'Omar', email: null };
const LINA = { id: '3', name: 'Lina', email: null };

/** Sara brought Eara. Everyone is matched by the name they typed. */
function setUp() {
  const questions: { people: readonly PersonHere[]; answer(isYes: boolean): Promise<void> }[] = [];
  const searchedAs: Scope[] = [];
  const reader: Pick<MemoryReader, 'matchParticipants' | 'meetingContext' | 'find'> = {
    matchParticipants: async (_scope, people) => people.map(({ name }) => name),
    meetingContext: async () => ({ records: [] }),
    find: async (scope) => {
      searchedAs.push(scope);
      return { items: [], source: null };
    },
  };
  const room = createRoom({
    session: {
      workspaceId: 'w',
      joinerId: 'Sara',
      title: 'Fernway weekly',
      seriesKey: null,
      expiresAt: 0,
    },
    reader: reader as MemoryReader,
    confirm: (people) =>
      new Promise((resolve) => {
        const answer = async (isYes: boolean) => {
          resolve(isYes);
          await new Promise((done) => setImmediate(done));
        };
        questions.push({ people, answer });
      }),
    onConfirmed: () => {},
    onNamesChanged: () => {},
    log: () => {},
  });
  const names = () => questions.map(({ people }) => people.map(({ name }) => name));
  const memory = async () => (await room.search('who owns billing?')).memoryOff ?? 'on';
  const answer = (isYes: boolean) => questions.at(-1)?.answer(isYes);
  return { room, questions, names, memory, answer, searchedAs };
}

it('opens memory on a yes, never on a typed name alone', async () => {
  const { room, names, memory, answer, searchedAs } = setUp();
  await room.joined(SARA, NOW);
  await room.joined(OMAR, NOW);
  expect(await memory()).toBe('unconfirmed');
  expect(room.asker(OMAR.id)).toBeNull();
  expect(searchedAs).toEqual([]);
  expect(names().at(-1)).toEqual(['Sara', 'Omar']);

  await answer(true);
  expect(await memory()).toBe('on');
  expect(room.asker(OMAR.id)?.scope.personId).toBe('Omar');
});

it('closes when someone comes in, and asks about that person only', async () => {
  const { room, names, memory, answer } = setUp();
  await room.joined(SARA, NOW);
  await answer(true);
  await room.joined(LINA, NOW);
  expect(await memory()).toBe('unconfirmed');
  expect(names().at(-1)).toEqual(['Lina']);
  await answer(true);
  expect(await memory()).toBe('on');

  // Back under the same id: a yes never outlives being here.
  await room.left(LINA.id);
  await room.joined(LINA, NOW);
  expect(await memory()).toBe('unconfirmed');
  expect(names()).toHaveLength(3);
});

it('stays closed on a no, and asks nothing more until someone comes or goes', async () => {
  const { room, questions, memory, answer } = setUp();
  await room.joined(SARA, NOW);
  await answer(true);
  await room.joined(LINA, NOW);
  await answer(false);
  expect(await memory()).toBe('unconfirmed');
  expect(questions).toHaveLength(2);

  await room.left(LINA.id);
  expect(await memory()).toBe('on');
});

it('never counts a yes for someone who came after the question', async () => {
  const { room, questions, memory } = setUp();
  await room.joined(SARA, NOW);
  await room.joined(LINA, NOW);
  await room.left(LINA.id);
  await room.joined({ ...LINA, id: '4' }, NOW);
  await questions[1]?.answer(true);
  expect(await memory()).toBe('unconfirmed');
});

it('says when two people came under one name, the name of whoever is asked included', async () => {
  const { room, questions, answer } = setUp();
  await room.joined(SARA, NOW);
  expect(questions.at(-1)?.people).toEqual([{ name: 'Sara', isInviter: true, isTwice: false }]);
  await answer(true);
  await room.joined({ ...SARA, id: '9' }, NOW);
  expect(questions.at(-1)?.people).toEqual([{ name: 'Sara', isInviter: true, isTwice: true }]);
});

it('stays closed while whoever brought Eara is not in the call to see them', async () => {
  const { room, questions, memory } = setUp();
  await room.joined(OMAR, NOW);
  expect(await memory()).toBe('unconfirmed');
  expect(questions).toEqual([]);

  // They came, were asked, and left before they answered.
  await room.joined(SARA, NOW);
  await room.left(SARA.id);
  await questions.at(-1)?.answer(true);
  expect(await memory()).toBe('unconfirmed');
});
