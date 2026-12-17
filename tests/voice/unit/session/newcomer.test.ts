import type { MemoryReader } from '@eara/memory';
import { openMeeting } from '@voice/session/meeting.ts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const QUESTION = 'Eara, what is the hiring plan?';

/** Memory holds one thing, and only Sara may see it. */
function setUp(searchMs: number) {
  const answeredFrom: string[] = [];
  const heard: string[] = [];
  let finishAnswer: () => void = () => {};
  let hear: (transcript: string) => void = () => {};
  let speak: (pcm: Uint8Array) => void = () => {};
  const reader: Pick<MemoryReader, 'matchParticipants' | 'meetingContext' | 'find'> = {
    matchParticipants: async (_scope, people) => people.map(({ name }) => name),
    meetingContext: async () => ({ records: [], loadedAt: new Date(0) }),
    find: async (scope) => {
      const text = scope.listenerIds === undefined ? 'SECRET' : 'shared';
      await new Promise((resolve) => setTimeout(resolve, searchMs));
      return { items: [{ text }], source: null } as unknown as Awaited<
        ReturnType<MemoryReader['find']>
      >;
    },
  };
  const meeting = openMeeting({
    session: {
      workspaceId: 'w',
      joinerId: 'Sara',
      title: 'Fernway weekly',
      seriesKey: null,
      expiresAt: 0,
    },
    botName: 'Eara',
    reader: reader as MemoryReader,
    addressChecker: { version: 'a', check: async () => false },
    voiceAnswerer: {
      version: 'v',
      stream: async ({ found }, onPiece) => {
        answeredFrom.push(found);
        onPiece(found);
        await new Promise<void>((resolve) => {
          finishAnswer = resolve;
        });
        return { text: found };
      },
    },
    transcriber: {
      open: (_names, onTurn) => {
        hear = (transcript) => onTurn({ event: 'EndOfTurn', transcript });
        return { send: () => {}, setKeyterms: () => {}, close: () => {} };
      },
    },
    speaker: {
      open: (onAudio) => {
        speak = onAudio;
        return { say: () => {}, flush: () => {}, clear: () => {}, close: () => {} };
      },
    },
    sendChat: async () => {},
    log: () => {},
  });
  meeting.page({
    audio: (pcm) => heard.push(`audio ${pcm[0]}`),
    send: (message) => heard.push(message.kind),
  });
  const join = (id: number, name: string) =>
    meeting.recall({
      event: 'participant_events.join',
      data: {
        data: {
          participant: { id, name, email: null },
          timestamp: { absolute: '2026-12-12T10:00:00Z' },
        },
      },
    });
  return {
    meeting,
    join,
    ask: () => hear(QUESTION),
    audio: (byte: number) => speak(new Uint8Array([byte])),
    finishAnswer: () => finishAnswer(),
    answeredFrom,
    heard,
  };
}
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('when someone joins who may not see what Eara found', () => {
  it('looks again instead of answering from a search that was already running', async () => {
    const { meeting, join, ask, answeredFrom } = setUp(500);
    join(1, 'Sara');
    await wait(10);
    ask();
    await wait(100);
    join(2, 'Omar');
    await wait(1_000);
    meeting.close();
    expect(answeredFrom).toEqual(['shared']);
  });

  it('stops an answer being spoken, and starts it over for everyone', async () => {
    const { meeting, join, ask, audio, answeredFrom, heard } = setUp(0);
    join(1, 'Sara');
    await wait(10);
    ask();
    await wait(10);
    heard.length = 0;
    join(2, 'Omar');
    audio(1);
    await wait(10);
    meeting.close();
    expect(heard[0]).toBe('stop');
    expect(heard).not.toContain('audio 1');
    expect(answeredFrom).toEqual(['SECRET', 'shared']);
  });

  it('looks again when the same question is asked later, and says nothing until then', async () => {
    const { meeting, join, ask, finishAnswer, answeredFrom } = setUp(0);
    join(1, 'Sara');
    await wait(10);
    ask();
    await wait(10);
    finishAnswer();
    await wait(10);
    join(2, 'Omar');
    await wait(1_000);
    expect(answeredFrom).toEqual(['SECRET']);
    ask();
    await wait(10);
    meeting.close();
    expect(answeredFrom).toEqual(['SECRET', 'shared']);
  });
});
