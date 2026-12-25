import type { MemoryReader } from '@eara/memory';
import { plan } from '@support/mocks/models.ts';
import { openMeeting } from '@voice/session/meeting.ts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const QUESTION = 'Eara, what is the hiring plan?';

/** Memory holds one thing, and only Sara may see it. Recall announces Eara too. */
function setUp(searchMs: number, announced = true) {
  const answeredFrom: string[] = [];
  const toldBefore: string[][] = [];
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
    planner: { version: 'p', plan: async (question) => plan(question) },
    addressChecker: { version: 'a', check: async () => false },
    voiceAnswerer: {
      version: 'v',
      stream: async ({ found, recent }, onPiece) => {
        answeredFrom.push(found);
        toldBefore.push(recent.map(({ text }) => text));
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
  const event = (kind: string, id: number, name: string) =>
    meeting.recall({
      event: `participant_events.${kind}`,
      data: {
        data: {
          participant: { id, name, email: null },
          timestamp: { absolute: '2026-12-12T10:00:00Z' },
        },
      },
    });
  const join = (id: number, name: string) => event('join', id, name);
  if (announced) join(0, 'Eara');
  return {
    meeting,
    join,
    startTalking: (id: number, name: string) => event('speech_on', id, name),
    ask: (question = QUESTION) => hear(question),
    audio: (byte: number) => speak(new Uint8Array([byte])),
    finishAnswer: () => finishAnswer(),
    answeredFrom,
    toldBefore,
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

  it('does not tell them what was said before they came', async () => {
    const { meeting, join, ask, finishAnswer, toldBefore } = setUp(0);
    join(1, 'Sara');
    await wait(10);
    ask();
    await wait(10);
    finishAnswer();
    await wait(10);
    join(2, 'Omar');
    await wait(10);
    ask('Eara, what did you just say?');
    await wait(1_000);
    meeting.close();
    expect(toldBefore).toEqual([[], []]);
  });

  it('counts a second Eara as a person', async () => {
    const { meeting, join, ask, answeredFrom } = setUp(0);
    join(1, 'Sara');
    join(2, 'Eara');
    await wait(10);
    ask();
    await wait(10);
    meeting.close();
    expect(answeredFrom).toEqual(['shared']);
  });
});

describe('when Eara cannot be sure who is there', () => {
  const answerWith = async (
    room: ReturnType<typeof setUp>,
    happens: (room: ReturnType<typeof setUp>) => void,
  ) => {
    room.join(1, 'Sara');
    await wait(10);
    happens(room);
    room.ask();
    await wait(1_000);
    room.meeting.close();
    return room.answeredFrom;
  };

  it('uses no memory in a meeting she picked up midway', async () => {
    expect(await answerWith(setUp(0, false), () => {})).toEqual(['']);
  });

  it('uses no memory once the connection that says who joins was lost', async () => {
    expect(await answerWith(setUp(0), ({ meeting }) => meeting.recallLost())).toEqual(['']);
  });

  it('uses no memory while someone who was never announced is talking', async () => {
    const heard = ({ startTalking }: ReturnType<typeof setUp>) => startTalking(5, 'Omar');
    expect(await answerWith(setUp(0), heard)).toEqual(['']);
  });
});

it('keeps talking to the new page when the old one closes late', async () => {
  const { meeting, join, ask, audio } = setUp(0);
  const heard: Uint8Array[] = [];
  const link = { audio: (pcm: Uint8Array) => void heard.push(pcm), send: () => {} };
  const old = meeting.page({ ...link });
  meeting.page(link);
  old.closed();
  join(1, 'Sara');
  await wait(10);
  ask();
  await wait(10);
  audio(7);
  meeting.close();
  expect(heard).toEqual([new Uint8Array([7])]);
});
