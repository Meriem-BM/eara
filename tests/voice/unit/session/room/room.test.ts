import type { Scope } from '@eara/core';
import type { MemoryReader } from '@eara/memory';
import { plan } from '@support/mocks/models.ts';
import { createRoom } from '@voice/session/room/room.ts';
import { describe, expect, it } from 'vitest';

const SARA = { id: '1', name: 'Sara', email: null };
const OMAR = { id: '2', name: 'Omar', email: null };

/** Each lookup waits until the test lets it finish. */
function setUp() {
  const lookups: Array<() => void> = [];
  const searchedAs: Scope[] = [];
  const reader: Pick<MemoryReader, 'matchParticipants' | 'meetingContext' | 'find'> = {
    matchParticipants: (_scope, people) =>
      new Promise((resolve) => lookups.push(() => resolve(people.map(({ name }) => name)))),
    meetingContext: async () => ({ records: [], loadedAt: new Date(0) }),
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
    planner: { version: 'p', plan: async (question) => plan(question) },
    botName: 'Eara',
    onNamesChanged: () => {},
    log: () => {},
  });
  void room.joined({ id: '9', name: 'Eara', email: null });
  return { room, lookups, searchedAs };
}

const everyone: Scope = { workspaceId: 'w', personId: 'Sara', listenerIds: ['Omar', 'Sara'] };

describe('the room', () => {
  it('keeps memory off from the moment someone joins until it knows who they are', async () => {
    const { room, lookups, searchedAs } = setUp();
    const sara = room.joined(SARA);
    lookups[0]?.();
    await sara;
    const omar = room.joined(OMAR);
    await room.search('who owns billing?');
    expect(searchedAs).toEqual([]);
    lookups[1]?.();
    await omar;
    await room.search('who owns billing?');
    expect(searchedAs).toEqual([everyone]);
  });

  it('ignores a slow lookup for a room that has changed since', async () => {
    const { room, lookups, searchedAs } = setUp();
    const sara = room.joined(SARA);
    const omar = room.joined(OMAR);
    lookups[1]?.();
    await omar;
    lookups[0]?.();
    await sara;
    await room.search('who owns billing?');
    expect(searchedAs).toEqual([everyone]);
  });

  it('knows who is here now, without counting Eara', async () => {
    const { room, lookups } = setUp();
    const names = room.participantNames();
    void room.joined(SARA);
    void room.joined(OMAR);
    expect([...names]).toEqual(['Sara', 'Omar']);
    void room.left(SARA.id);
    expect([...names]).toEqual(['Omar']);
    expect(lookups).toHaveLength(3);
  });
});
