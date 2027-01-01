import type { Scope } from '@eara/core';
import type { MemoryReader } from '@eara/memory';
import { createRoom } from '@voice-app/session/room/room.ts';
import { describe, expect, it } from 'vitest';

const NOW = new Date('2026-12-12T10:00:00Z');
const SARA = { id: '1', name: 'Sara', email: null };
const OMAR = { id: '2', name: 'Omar', email: null };

/** Each lookup waits until the test lets it finish. */
function setUp() {
  const lookups: Array<() => void> = [];
  const searchedAs: Scope[] = [];
  const reader: Pick<MemoryReader, 'matchParticipants' | 'meetingContext' | 'find'> = {
    matchParticipants: (_scope, people) =>
      new Promise((resolve) => lookups.push(() => resolve(people.map(({ name }) => name)))),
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
    confirm: async () => true,
    onConfirmed: () => {},
    onNamesChanged: () => {},
    log: () => {},
  });
  const finish = async (at: number) => {
    lookups[at]?.();
    await new Promise((resolve) => setImmediate(resolve));
  };
  return { room, lookups, finish, searchedAs };
}

const everyone: Scope = { workspaceId: 'w', personId: 'Sara', listenerIds: ['Omar', 'Sara'] };

describe('the room', () => {
  it('keeps memory off from the moment someone joins until it knows who they are', async () => {
    const { room, finish, searchedAs } = setUp();
    void room.joined(SARA, NOW);
    // Who is here, then the same again once they were confirmed.
    await finish(0);
    await finish(1);
    expect((await room.search('who owns billing?')).memoryOff).toBeUndefined();
    void room.joined(OMAR, NOW);
    const search = room.search('who owns billing?');
    await finish(2);
    expect((await search).memoryOff).toBe('unconfirmed');
    await finish(3);
    await room.search('who owns billing?');
    expect(searchedAs).toEqual([{ workspaceId: 'w', personId: 'Sara' }, everyone]);
  });

  it('ignores a slow lookup for a room that has changed since', async () => {
    const { room, finish, searchedAs } = setUp();
    void room.joined(SARA, NOW);
    void room.joined(OMAR, NOW);
    await finish(1);
    await finish(2);
    await finish(0);
    await room.search('who owns billing?');
    expect(searchedAs).toEqual([everyone]);
  });

  it('knows who is here now', async () => {
    const { room, lookups } = setUp();
    const names = room.participantNames();
    void room.joined(SARA, NOW);
    void room.joined(OMAR, NOW);
    expect([...names]).toEqual(['Sara', 'Omar']);
    void room.left(SARA.id);
    expect([...names]).toEqual(['Omar']);
    expect(lookups).toHaveLength(3);
  });
});
