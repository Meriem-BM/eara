import type { MemoryReader } from '@eara/memory';
import { MEMORY_OFF } from '@voice-app/common/constants/phrases.ts';
import { openMeeting } from '@voice-app/session/meeting.ts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const QUESTION = 'Eara, what is the hiring plan?';

const RECORDING_STARTED = new Date('2026-12-12T10:00:00Z').getTime();

/** Memory holds one thing, and only Sara may see it. Recall connects just after it starts recording. */
function setUp(searchMs: number, connectedAfterMs = 700, whoIsThere = Promise.resolve(true)) {
  const answeredFrom: string[] = [];
  const toldBefore: string[][] = [];
  const heard: string[] = [];
  const posted: string[] = [];
  let finishAnswer: () => void = () => {};
  let hear: (transcript: string) => void = () => {};
  let speak: (pcm: Uint8Array) => void = () => {};
  const reader: Pick<MemoryReader, 'matchParticipants' | 'meetingContext' | 'find'> = {
    matchParticipants: async (_scope, people) => people.map(({ name }) => name),
    meetingContext: async () => ({ records: [] }),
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
      stream: async ({ found, recent }, onPiece) => {
        answeredFrom.push(found);
        toldBefore.push(recent.map(({ text }) => text));
        onPiece(found);
        await new Promise<void>((resolve) => {
          finishAnswer = resolve;
        });
        return { text: found, handOver: null };
      },
    },
    askWhoIsThere: () => whoIsThere,
    askAgent: async () => Promise.reject(new Error('not asked here')),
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
    sendChat: async (_botId, message) => void posted.push(message),
    leave: async () => {},
    timeIsUp: async () => false,
    log: () => {},
  });
  meeting.recallConnected(new Date(RECORDING_STARTED + connectedAfterMs));
  meeting.page({
    audio: (pcm) => heard.push(`audio ${pcm[0]}`),
    send: (message) => heard.push(message.kind),
  });
  const event = (kind: string, id: number, name: string) =>
    meeting.recall({
      event: `participant_events.${kind}`,
      data: {
        bot: { id: 'bot-1' },
        data: {
          participant: { id, name, email: null },
          timestamp: { absolute: '2026-12-12T10:01:00Z', relative: 60 },
        },
      },
    });
  const join = (id: number, name: string) => event('join', id, name);
  return {
    meeting,
    join,
    leave: (id: number, name: string) => event('leave', id, name),
    startTalking: (id: number, name: string) => event('speech_on', id, name),
    /** A finished line, `startSeconds` into the recording. Everyone joins at 60. */
    say: (text: string, startSeconds: number) =>
      meeting.recall({
        event: 'transcript.data',
        data: {
          data: {
            participant: { id: 1, name: 'Sara', email: null },
            words: [{ text, start_timestamp: { relative: startSeconds }, end_timestamp: null }],
          },
        },
      }),
    ask: (question = QUESTION) => hear(question),
    audio: (byte: number) => speak(new Uint8Array([byte])),
    finishAnswer: () => finishAnswer(),
    answeredFrom,
    toldBefore,
    heard,
    posted,
  };
}
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => vi.useFakeTimers({ now: RECORDING_STARTED + 60_000 }));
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

  it('does not tell them a line said before they came and written down after', async () => {
    const { meeting, join, ask, say, toldBefore } = setUp(0);
    join(1, 'Sara');
    await wait(10);
    join(2, 'Omar');
    say('We are letting Omar go.', 58);
    say('Welcome, Omar.', 61);
    await wait(10);
    ask('Eara, what were you talking about?');
    await wait(1_000);
    meeting.close();
    expect(toldBefore).toEqual([['Welcome, Omar.']]);
  });

  it('counts someone called Eara as a person', async () => {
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

it('looks again for everyone who is left when the same question comes after someone leaves', async () => {
  const { meeting, join, leave, ask, finishAnswer, answeredFrom } = setUp(0);
  const page = meeting.page({ audio: () => {}, send: () => {} });
  join(1, 'Sara');
  join(2, 'Omar');
  await wait(10);
  for (const happens of [() => leave(2, 'Omar'), () => {}]) {
    ask();
    await wait(10);
    finishAnswer();
    page.message({ kind: 'playback', event: 'started' });
    page.message({ kind: 'playback', event: 'ended' });
    happens();
    await wait(1_000);
  }
  meeting.close();
  expect(answeredFrom).toEqual(['shared', 'SECRET']);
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

  it('uses no memory in a meeting it picked up midway', async () => {
    expect(await answerWith(setUp(0, 3_000), () => {})).toEqual(['']);
  });

  it('uses no memory once the connection that says who joins was lost', async () => {
    expect(await answerWith(setUp(0), ({ meeting }) => meeting.recallLost())).toEqual(['']);
  });

  it('uses no memory while someone who was never announced is talking', async () => {
    const heard = ({ startTalking }: ReturnType<typeof setUp>) => startTalking(5, 'Omar');
    expect(await answerWith(setUp(0), heard)).toEqual(['']);
  });
});

it('says once in the chat why it uses no memory, and only when asked something', async () => {
  const { meeting, join, ask, finishAnswer, posted } = setUp(0);
  join(1, 'Sara');
  await wait(10);
  meeting.recallLost();
  expect(posted).toEqual([]);
  for (const question of [QUESTION, 'Eara, who owns billing?']) {
    ask(question);
    await wait(1_000);
    finishAnswer();
    await wait(1_000);
  }
  meeting.close();
  expect(posted).toEqual([MEMORY_OFF.unsure]);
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

it('answers again when the page comes back after dropping while Eara was talking', async () => {
  const { meeting, join, ask, finishAnswer, answeredFrom } = setUp(0);
  const link = { audio: () => {}, send: () => {} };
  const dropped = meeting.page(link);
  join(1, 'Sara');
  await wait(10);
  ask();
  await wait(10);
  finishAnswer();
  dropped.message({ kind: 'playback', event: 'started' });
  dropped.closed();
  meeting.page(link);
  await wait(1_000);
  ask('Eara, who owns billing?');
  await wait(1_000);
  meeting.close();
  expect(answeredFrom).toHaveLength(2);
});

it('uses memory from the yes on, also for a question it was asked before', async () => {
  let sayYes: (isYes: boolean) => void = () => {};
  const whoIsThere = new Promise<boolean>((resolve) => {
    sayYes = resolve;
  });
  const { meeting, join, ask, finishAnswer, answeredFrom, posted } = setUp(0, 700, whoIsThere);
  join(1, 'Sara');
  await wait(10);
  ask();
  await wait(10);
  finishAnswer();
  await wait(10);
  expect(answeredFrom).toEqual(['']);
  expect(posted).toEqual([MEMORY_OFF.unconfirmed]);

  sayYes(true);
  // Long enough not to be one sentence with the first.
  await wait(10_000);
  ask();
  await wait(10);
  meeting.close();
  expect(answeredFrom).toEqual(['', 'SECRET']);
});
