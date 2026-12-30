import type { Question } from '@eara/agent';
import { type AgentReply, EaraError } from '@eara/core';
import type { MemoryReader } from '@eara/memory';
import { AFTERWARDS, HANDED_OVER } from '@voice-app/common/constants/phrases.ts';
import { openMeeting } from '@voice-app/session/meeting.ts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Work that goes on in the background of a whole meeting: only the models, memory and the agent
// are fake.

const STARTED = new Date('2026-12-12T10:00:00Z').getTime();
const SARA = 1;
const OMAR = 2;
const PRICE = 'Eara, how did the Fernway price change, and why?';
const TELL_LINA = 'Eara, tell Lina the launch moved.';
const PROPOSAL = `I'll send Lina this: “The launch moved.” Shall I go ahead?`;

const reply = (answer: string, outcome: AgentReply['outcome'] = 'answered'): AgentReply => ({
  runId: 'run-1',
  answer,
  outcome,
  abstained: false,
  citations: [],
  latencyMs: 0,
});

function setUp({ guest }: { guest?: string } = {}) {
  const said: string[] = [];
  const posted: string[] = [];
  const asked: Question[] = [];
  const mayHandOver: boolean[] = [];
  let finish: (result: AgentReply | Error) => void = () => {};
  let hear: (event: 'StartOfTurn' | 'EndOfTurn', transcript: string) => void = () => {};
  const reader: Pick<MemoryReader, 'matchParticipants' | 'meetingContext' | 'find'> = {
    matchParticipants: async (_scope, people) =>
      people.map(({ name }) => (name === guest ? null : name)),
    meetingContext: async () => ({ records: [] }),
    find: async () =>
      ({ items: [], source: null }) as unknown as Awaited<ReturnType<MemoryReader['find']>>,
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
      stream: async ({ question, canHandOver }, onPiece) => {
        mayHandOver.push(canHandOver);
        if (canHandOver && !question.startsWith('who')) {
          return { text: '', handOver: { topic: 'the Fernway price' } };
        }
        onPiece('Omar does.');
        return { text: 'Omar does.', handOver: null };
      },
    },
    askAgent: (question) => {
      asked.push(question);
      return new Promise((resolve, reject) => {
        finish = (result) => (result instanceof Error ? reject(result) : resolve(result));
      });
    },
    transcriber: {
      open: (_names, onTurn) => {
        hear = (event, transcript) => onTurn({ event, transcript });
        return { send: () => {}, setKeyterms: () => {}, close: () => {} };
      },
    },
    speaker: {
      open: () => ({
        // The page plays it, and says so.
        say: (text) => {
          said.push(text);
          setTimeout(() => page.message({ kind: 'playback', event: 'started' }), 100);
          setTimeout(() => page.message({ kind: 'playback', event: 'ended' }), 400);
        },
        flush: () => {},
        clear: () => {},
        close: () => {},
      }),
    },
    sendChat: async (_botId, message) => void posted.push(message),
    leave: async () => {},
    timeIsUp: async () => false,
    log: () => {},
  });
  meeting.recallConnected(new Date(STARTED));
  const page = meeting.page({ audio: () => {}, send: () => {} });

  const names = new Map([
    [SARA, 'Sara'],
    [OMAR, 'Omar'],
    [3, 'Lina'],
  ]);
  const event = (kind: string, id: number) =>
    meeting.recall({
      event: `participant_events.${kind}`,
      data: {
        bot: { id: 'bot-1' },
        data: {
          participant: { id, name: names.get(id), email: null },
          timestamp: { absolute: '2026-12-12T10:00:01Z', relative: 1 },
        },
      },
    });
  /** One turn, from the first sound to the last. */
  const say = async (id: number, text: string) => {
    event('speech_on', id);
    hear('StartOfTurn', '');
    await wait(500);
    event('speech_off', id);
    hear('EndOfTurn', text);
    await wait(10);
  };
  return {
    meeting,
    join: (id: number) => event('join', id),
    startTalking: (id: number) => event('speech_on', id),
    say,
    finish: async (result: AgentReply | Error) => {
      finish(result);
      await wait(10);
    },
    said,
    posted,
    asked,
    mayHandOver,
  };
}

const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
/** Longer than any pause Eara waits for. */
const aPause = () => wait(5_000);

/** Sara and Omar are here. */
async function inAMeeting(options?: Parameters<typeof setUp>[0]) {
  const room = setUp(options);
  room.join(SARA);
  room.join(OMAR);
  await wait(10);
  return room;
}

/** Sara asked for a message to Lina, and heard what it says. */
async function proposed() {
  const room = await inAMeeting();
  await room.say(SARA, TELL_LINA);
  await room.finish(reply(PROPOSAL, 'needs_approval'));
  await aPause();
  expect(room.said.at(-1)).toBe(`Sara, ${PROPOSAL}`);
  return room;
}

beforeEach(() => vi.useFakeTimers({ now: STARTED + 1_000 }));
afterEach(() => vi.useRealTimers());

describe('work in the background of a meeting', () => {
  it('goes on while others are answered, and comes back at a pause', async () => {
    const { say, finish, startTalking, said, asked, meeting } = await inAMeeting();
    await say(SARA, PRICE);
    expect(said).toEqual([HANDED_OVER[0]]);

    await say(OMAR, 'Eara, who owns billing?');
    expect(said.at(-1)).toBe('Omar does.');

    startTalking(OMAR);
    await finish(reply('It went up in March, to cover support.'));
    await aPause();
    expect(said.at(-1)).toBe('Omar does.');

    await say(OMAR, 'Right.');
    await aPause();
    meeting.close();
    expect(said.at(-1)).toBe('About the Fernway price: It went up in March, to cover support.');
    expect(asked).toHaveLength(1);
  });

  it('asks as the person who asked, with only what everyone there may see', async () => {
    const { say, asked, meeting } = await inAMeeting();
    await say(OMAR, PRICE);
    meeting.close();
    expect(asked).toMatchObject([
      { surface: 'voice', scope: { personId: 'Omar', listenerIds: ['Omar', 'Sara'] } },
    ]);
  });

  it('is posted in the chat when nobody stops talking', async () => {
    const { say, finish, startTalking, said, posted, meeting } = await inAMeeting();
    await say(SARA, PRICE);
    startTalking(OMAR);
    await finish(reply('It went up in March.'));
    await wait(16_000);
    meeting.close();
    expect(posted).toEqual(['About the Fernway price: It went up in March.']);
    expect(said).toEqual([HANDED_OVER[0]]);
  });

  it('stops on "never mind"', async () => {
    const { say, finish, said, asked, meeting } = await inAMeeting();
    await say(SARA, PRICE);
    await say(SARA, 'Eara, never mind.');
    expect(asked[0]?.signal?.aborted).toBe(true);
    await finish(reply('It went up in March.'));
    await aPause();
    meeting.close();
    expect(said.at(-1)).toBe(AFTERWARDS.dropped);
  });

  it('says when it could not finish, and notes it for later after a yes', async () => {
    const { say, finish, said, asked, meeting } = await inAMeeting();
    await say(SARA, PRICE);
    await finish(new EaraError('unavailable', 'down'));
    await aPause();
    expect(said.at(-1)).toBe(AFTERWARDS.tooLong('the Fernway price'));
    await say(SARA, 'Yes, please.');
    meeting.close();
    expect(asked[1]?.question).toBe(
      AFTERWARDS.noteThis('how did the Fernway price change, and why?'),
    );
  });
});

describe('a yes to a message', () => {
  it('counts from the person who asked', async () => {
    const { say, asked, meeting } = await proposed();
    await say(SARA, 'Yes.');
    meeting.close();
    expect(asked[1]).toMatchObject({ question: 'Yes.', channelRef: asked[0]?.channelRef });
  });

  it('counts when someone else was talking to Eara in between', async () => {
    const room = await inAMeeting();
    await room.say(SARA, TELL_LINA);
    await room.say(OMAR, 'Eara, who owns billing?');
    await room.finish(reply(PROPOSAL, 'needs_approval'));
    await aPause();
    await room.say(SARA, 'Yes.');
    room.meeting.close();
    expect(room.asked[1]?.question).toBe('Yes.');
  });

  it('does not count from anyone else', async () => {
    const { say, asked, meeting } = await proposed();
    await say(OMAR, 'Yes.');
    await say(OMAR, 'Eara, yes go ahead.');
    meeting.close();
    expect(asked.filter(({ channelRef }) => channelRef === asked[0]?.channelRef)).toHaveLength(1);
  });

  it('is asked for again when more than one voice was heard', async () => {
    const { say, startTalking, said, asked, meeting } = await proposed();
    startTalking(OMAR);
    await say(SARA, 'Yes.');
    meeting.close();
    expect(said.at(-1)).toBe(AFTERWARDS.whoSaidThat('Sara'));
    expect(asked).toHaveLength(1);
  });

  it('is never said to have failed when it may have gone out', async () => {
    const { say, finish, said, meeting } = await proposed();
    await say(SARA, 'Yes.');
    await finish(new EaraError('unavailable', 'down'));
    await aPause();
    meeting.close();
    expect(said.at(-1)).toBe(AFTERWARDS.unsure);
  });

  it('is not taken back by "never mind" once it was given', async () => {
    const { say, finish, said, asked, meeting } = await proposed();
    await say(SARA, 'Yes.');
    await say(SARA, 'Eara, never mind.');
    expect(asked[1]?.signal?.aborted).toBe(false);
    await finish(reply("It's on its way to Lina."));
    await aPause();
    meeting.close();
    expect(said.at(-1)).toBe("It's on its way to Lina.");
  });
});

describe('when someone joins meanwhile', () => {
  it('drops the work, and tells them nothing of it', async () => {
    const { join, say, finish, said, posted, asked, meeting } = await inAMeeting();
    await say(SARA, PRICE);
    join(3);
    await finish(reply('It went up in March.'));
    await aPause();
    meeting.close();
    expect(asked[0]?.signal?.aborted).toBe(true);
    expect(said.at(-1)).toBe(AFTERWARDS.someoneJoined);
    expect([...said, ...posted].join(' ')).not.toContain('March');
  });

  it('drops an answer that was waiting for a pause', async () => {
    const { join, say, finish, startTalking, said, posted, meeting } = await inAMeeting();
    await say(SARA, PRICE);
    startTalking(OMAR);
    await finish(reply('It went up in March.'));
    join(3);
    await wait(20_000);
    meeting.close();
    expect([...said, ...posted].join(' ')).not.toContain('March');
  });

  it('no longer takes a yes to what was read out before', async () => {
    const { join, say, asked, meeting } = await proposed();
    join(3);
    await aPause();
    await say(SARA, 'Eara, yes.');
    meeting.close();
    expect(asked.filter(({ channelRef }) => channelRef === asked[0]?.channelRef)).toHaveLength(1);
  });

  it('finishes what was already agreed, without saying what it was', async () => {
    const { join, say, finish, said, posted, asked, meeting } = await proposed();
    await say(SARA, 'Yes.');
    join(3);
    await finish(reply("It's on its way to Lina: the launch moved."));
    await wait(20_000);
    meeting.close();
    expect(asked[1]?.signal?.aborted).toBe(false);
    expect([...said, ...posted]).toContain(AFTERWARDS.doneBefore('Sara'));
    expect([...said, ...posted].join(' ')).not.toContain('on its way');
  });
});

it('hands nothing over while there is a guest', async () => {
  const { say, asked, mayHandOver, meeting } = await inAMeeting({ guest: 'Omar' });
  await say(SARA, PRICE);
  await aPause();
  meeting.close();
  expect(mayHandOver).toEqual([false]);
  expect(asked).toEqual([]);
});
