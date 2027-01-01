import type { Question } from '@eara/agent';
import { type AgentReply, EaraError } from '@eara/core';
import type { MemoryReader } from '@eara/memory';
import { fakeVoice } from '@support/voice.ts';
import { noteThis, PHRASES } from '@voice-app/common/constants/phrases.ts';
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
  const posted: string[] = [];
  const asked: Question[] = [];
  const finishers: ((result: AgentReply | Error) => void)[] = [];
  const mayHandOver: boolean[] = [];
  const askers: (string | null)[] = [];
  const chat = { fails: false, delayMs: 0 };
  /** What the model says of a line that calls nobody it knows. */
  const check = { isForEara: false };
  let finish: (result: AgentReply | Error) => void = () => {};
  let hear: (event: 'StartOfTurn' | 'EndOfTurn', transcript: string) => void = () => {};
  let hearVoice: { onAudio(sound: Uint8Array): void; onSpoken(): void } | undefined;
  const voice = fakeVoice({
    audio: (sound) => hearVoice?.onAudio(sound),
    spoken: () => hearVoice?.onSpoken(),
    playback: (event) => {
      if (event !== 'lost') page.message({ kind: 'playback', event });
    },
    played: (id) => page.message({ kind: 'played', id }),
  });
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
    addressChecker: { version: 'a', check: async () => check.isForEara },
    voiceAnswerer: {
      version: 'v',
      stream: async ({ question, asker, canHandOver }, onPiece) => {
        askers.push(asker);
        mayHandOver.push(canHandOver);
        if (canHandOver && !question.startsWith('who')) {
          return { text: '', handOver: { topic: 'the Fernway price' } };
        }
        onPiece('Omar does.');
        return { text: 'Omar does.', handOver: null };
      },
    },
    askWhoIsThere: async () => true,
    askAgent: (question) => {
      asked.push(question);
      return new Promise((resolve, reject) => {
        finish = (result) => (result instanceof Error ? reject(result) : resolve(result));
        finishers.push(finish);
      });
    },
    transcriber: {
      open: (_names, onTurn) => {
        hear = (event, transcript) => onTurn({ event, transcript });
        return { send: () => {}, setKeyterms: () => {}, close: () => {} };
      },
    },
    speaker: {
      open: (onAudio, onSpoken) => {
        hearVoice = { onAudio, onSpoken };
        return { ...voice.speech, close: () => {} };
      },
    },
    sendChat: async (_botId, message) => {
      if (chat.delayMs > 0) await wait(chat.delayMs);
      if (chat.fails) throw new Error('chat is down');
      posted.push(message);
    },
    leave: async () => {},
    timeIsUp: async () => false,
    log: () => {},
  });
  meeting.recallConnected(new Date(STARTED));
  const page = meeting.page({
    audio: voice.output.audio,
    send: (message) => {
      if (message.kind === 'mark') voice.output.mark(message.id);
      if (message.kind === 'stop') voice.output.stop();
    },
  });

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
    // Longer than old sound is dropped for, after which it speaks again.
    await wait(500);
  };
  return {
    meeting,
    join: (id: number) => event('join', id),
    leave: (id: number) => event('leave', id),
    startTalking: (id: number) => event('speech_on', id),
    /** The page hears a voice over Eara's. */
    talkOver: () => page.message({ kind: 'talkedOver', voicedMs: 600 }),
    say,
    finish: async (result: AgentReply | Error) => {
      finish(result);
      await wait(10);
    },
    /** Ends the request asked at that place, counted from 0. */
    finishAt: async (at: number, result: AgentReply) => {
      finishers[at]?.(result);
      await wait(10);
    },
    chat,
    check,
    ...voice,
    posted,
    asked,
    mayHandOver,
    askers,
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
  it('says who asks, also when a guest is here', async () => {
    const room = await inAMeeting({ guest: 'Omar' });
    await room.say(OMAR, 'Eara, who has the demo?');
    await aPause();
    expect(room.askers).toEqual(['Omar']);
  });

  it('goes on while others are answered, and comes back at a pause', async () => {
    const { say, finish, startTalking, said, asked, meeting } = await inAMeeting();
    await say(SARA, PRICE);
    expect(said).toEqual([PHRASES.handedOver[0]]);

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
    expect(said).toEqual([PHRASES.handedOver[0]]);
  });

  // Eara stops listening to Sara 8 seconds after its last words.
  it.each([7_400, 7_700, 8_000])('is heard when it comes %i ms later', async (later) => {
    const { say, finish, said, heard, settings, meeting } = await inAMeeting();
    settings.delayMs = 350;
    await say(SARA, PRICE);
    await wait(later);
    await finish(reply('It went up in March.'));
    await wait(10_000);
    meeting.close();
    expect(heard.at(-1)).toBe('About the Fernway price: It went up in March.');
    expect(said.filter((text) => text.includes('March'))).toHaveLength(1);
  });

  it('takes no answer to a colleague for a question', async () => {
    const { say, asked, meeting } = await inAMeeting();
    await say(SARA, PRICE);
    await say(OMAR, 'While it does that, Sara, are you still okay to show the demo?');
    await say(SARA, "Yes, Thursday is fine. I'll use the staging version.");
    meeting.close();
    expect(asked).toHaveLength(1);
  });

  it('comes in the chat after "Eara, stop", and what they say next is not for Eara', async () => {
    const { say, finish, said, posted, asked, meeting } = await inAMeeting();
    await say(SARA, PRICE);
    await say(OMAR, 'Eara, stop.');
    await say(OMAR, 'I just wanted to say something first.');
    await finish(reply('It went up in March.'));
    await aPause();
    meeting.close();
    expect(asked).toHaveLength(1);
    expect(said.filter((text) => text.includes('March'))).toEqual([]);
    expect(posted).toEqual(['About the Fernway price: It went up in March.']);
  });

  it.each([
    ['said again when it had hardly begun', 0, 2, 0],
    ['put in the chat when they heard most of it', 5_000, 1, 1],
  ])('is %s before someone cut in', async (_what, heardMs, timesSaid, timesPosted) => {
    const { say, finish, talkOver, said, posted, settings, meeting } = await inAMeeting();
    await say(SARA, PRICE);
    await aPause();
    // It goes on for longer than they let it.
    settings.playsMs = 10_000;
    await finish(reply('It went up in March.'));
    await wait(heardMs + 500);
    settings.playsMs = 300;
    talkOver();
    await say(OMAR, 'Eara, who owns billing?');
    await aPause();
    meeting.close();
    const isAnswer = (text: string) => text.includes('March');
    expect(said.filter(isAnswer)).toHaveLength(timesSaid);
    expect(posted.filter(isAnswer)).toHaveLength(timesPosted);
  });

  it('stops on "never mind"', async () => {
    const { say, finish, said, asked, meeting } = await inAMeeting();
    await say(SARA, PRICE);
    await say(SARA, 'Eara, never mind.');
    expect(asked[0]?.signal?.aborted).toBe(true);
    await finish(reply('It went up in March.'));
    await aPause();
    meeting.close();
    expect(said.at(-1)).toBe(PHRASES.dropped);
  });

  it('stops on "never mind" when its name was misheard', async () => {
    const { say, said, asked, meeting } = await inAMeeting();
    await say(SARA, PRICE);
    await say(SARA, 'Era, never mind.');
    meeting.close();
    expect(asked[0]?.signal?.aborted).toBe(true);
    expect(said.at(-1)).toBe(PHRASES.dropped);
  });

  it('is finished without a word once nobody can tell who is there', async () => {
    const { say, finish, said, posted, asked, meeting } = await inAMeeting();
    await say(SARA, 'Eara, note that Dana owns the launch.');
    const before = [...said];
    meeting.recallLost();
    expect(asked[0]?.signal?.aborted).toBe(false);
    await finish(reply("I've noted that Dana owns the launch."));
    await wait(20_000);
    meeting.close();
    expect(said).toEqual(before);
    expect(posted).toEqual([]);
  });

  it('answers a new question asked instead of the detail, and still takes the detail', async () => {
    const { say, finish, said, asked, meeting } = await inAMeeting();
    await say(SARA, 'Eara, book a review with Lina.');
    await finish(reply('Which day?', 'needs_clarification'));
    await aPause();
    await say(SARA, 'Eara, who owns billing?');
    expect(said.at(-1)).toBe('Omar does.');
    expect(asked).toHaveLength(1);
    await say(SARA, 'Tuesday.');
    meeting.close();
    expect(asked[1]).toMatchObject({ question: 'Tuesday.', channelRef: asked[0]?.channelRef });
  });

  it('says when it could not finish, and notes it for later after a yes', async () => {
    const { say, finish, said, asked, meeting } = await inAMeeting();
    await say(SARA, PRICE);
    await finish(new EaraError('unavailable', 'down'));
    await aPause();
    expect(said.at(-1)).toBe(PHRASES.tooLong('the Fernway price'));
    await say(SARA, 'Yes, please.');
    meeting.close();
    expect(asked[1]?.question).toBe(noteThis('how did the Fernway price change, and why?'));
  });

  it('notes the whole request, and not only the last detail given', async () => {
    const { say, finish, asked, meeting } = await inAMeeting();
    await say(SARA, 'Eara, book a review with Lina.');
    await finish(reply('Which day?', 'needs_clarification'));
    await aPause();
    await say(SARA, 'Tuesday.');
    await finish(new EaraError('unavailable', 'down'));
    await aPause();
    await say(SARA, 'Yes, please.');
    meeting.close();
    expect(asked[2]?.question).toBe(noteThis('book a review with Lina. Tuesday.'));
  });
});

describe('a request that goes on after a short pause', () => {
  const FIRST = 'note that I should call the bank.';
  const SECOND = 'and also email Omar.';

  /** Sara paused, and Eara has taken on the first half without a word of it heard yet. */
  async function halfAsked() {
    const room = await inAMeeting();
    room.settings.delayMs = 5_000;
    await room.say(SARA, `Eara, ${FIRST}`);
    expect(room.asked).toHaveLength(1);
    return room;
  }

  it('is taken on once, as a whole', async () => {
    const { say, asked, meeting } = await halfAsked();
    await say(SARA, SECOND);
    meeting.close();
    expect(asked[0]?.signal?.aborted).toBe(true);
    expect(asked.slice(1).map(({ question }) => question)).toEqual([`${FIRST} ${SECOND}`]);
  });

  it('is taken on once, also when a noise kept Eara from being heard', async () => {
    const { say, settings, asked, meeting } = await inAMeeting();
    settings.isNoisy = true;
    await say(SARA, `Eara, ${FIRST}`);
    await say(SARA, SECOND);
    meeting.close();
    expect(asked[0]?.signal?.aborted).toBe(true);
    expect(asked.slice(1).map(({ question }) => question)).toEqual([`${FIRST} ${SECOND}`]);
  });

  it('is told of once when the first half was already done', async () => {
    const { say, finish, settings, said, asked, meeting } = await halfAsked();
    await finish(reply('That is the first half.'));
    settings.delayMs = 100;
    await say(SARA, SECOND);
    await finish(reply('That is all of it.'));
    await wait(20_000);
    meeting.close();
    expect(asked[1]?.question).toBe(`${FIRST} ${SECOND}`);
    expect(said.filter((text) => text.includes('That is'))).toEqual([
      'About the Fernway price: That is all of it.',
    ]);
  });

  it('is not started over once the first half changed something', async () => {
    const { say, asked, meeting } = await halfAsked();
    asked[0]?.onChange?.();
    await say(SARA, SECOND);
    meeting.close();
    expect(asked[0]?.signal?.aborted).toBe(false);
    expect(asked.slice(1).map(({ question }) => question)).toEqual([SECOND]);
  });
});

describe('a note that is already saved', () => {
  /** Eara saved it, and still has to say so. */
  async function noted({ isFinished }: { isFinished: boolean }) {
    const room = await inAMeeting();
    await room.say(SARA, 'Eara, note to book the venue.');
    room.asked[0]?.onChange?.();
    if (isFinished) await room.finish(reply('Noted: book the venue.'));
    return room;
  }

  it.each([false, true])(
    'is not said to be stopped by "never mind" (the work is over: %s)',
    async (isFinished) => {
      const { say, finish, said, asked, meeting } = await noted({ isFinished });
      await say(SARA, 'Eara, never mind.');
      expect(said.at(-1)).toBe(PHRASES.tooLate);
      expect(asked[0]?.signal?.aborted).toBe(false);
      if (!isFinished) await finish(reply('Noted: book the venue.'));
      await aPause();
      meeting.close();
      expect(said.at(-1)).toBe('About the Fernway price: Noted: book the venue.');
      expect(said).not.toContain(PHRASES.dropped);
    },
  );

  it.each([false, true])(
    'is not said to be dropped when someone joins (the work is over: %s)',
    async (isFinished) => {
      const { join, finish, said, posted, meeting } = await noted({ isFinished });
      join(3);
      if (!isFinished) await finish(reply('Noted: book the venue.'));
      await wait(20_000);
      meeting.close();
      const told = [...said, ...posted];
      expect(told).toContain(PHRASES.doneBefore('Sara'));
      expect(told).not.toContain(PHRASES.listenersChanged);
      expect(told.join(' ')).not.toContain('venue');
    },
  );

  it('is not offered again when what came after it failed', async () => {
    const { finish, said, meeting } = await noted({ isFinished: false });
    await finish(new EaraError('unavailable', 'down'));
    await aPause();
    meeting.close();
    expect(said.at(-1)).toBe(PHRASES.unsure);
  });
});

describe('an offer to note it for later', () => {
  async function offered() {
    const room = await inAMeeting();
    await room.say(SARA, PRICE);
    await room.finish(new EaraError('unavailable', 'down'));
    await aPause();
    return room;
  }

  it.each(["Please don't.", 'No, thanks.', 'Okay, not now.', 'Era, no thanks.'])(
    'is dropped on "%s"',
    async (no) => {
      const { say, said, asked, meeting } = await offered();
      await say(SARA, no);
      expect(said.at(-1)).toBe(PHRASES.okay);
      await say(SARA, 'Yes.');
      meeting.close();
      expect(asked).toHaveLength(1);
    },
  );

  it.each(['Okay, who owns billing?', 'Yes, who owns billing?', 'Yes, but not now.'])(
    'is not taken on "%s"',
    async (line) => {
      const { say, asked, meeting } = await offered();
      await say(SARA, line);
      meeting.close();
      expect(asked.filter(({ question }) => question.startsWith(noteThis('')))).toEqual([]);
    },
  );

  it('keeps what else they said with the yes', async () => {
    const { say, asked, meeting } = await offered();
    await say(SARA, 'Yes, remind me tomorrow.');
    meeting.close();
    expect(asked[1]?.question).toBe(
      noteThis('how did the Fernway price change, and why? Yes, remind me tomorrow.'),
    );
  });

  it.each(['Yes, please, Eara.', 'Sure, go ahead.', 'Please do, Era.', 'Yes, note that one.'])(
    'is taken on "%s"',
    async (yes) => {
      const { say, asked, meeting } = await offered();
      await say(SARA, yes);
      meeting.close();
      expect(asked[1]?.question).toContain(noteThis(''));
    },
  );
});

describe('a yes to a message', () => {
  it('counts from the person who asked', async () => {
    const { say, asked, meeting } = await proposed();
    await say(SARA, 'Yes.');
    meeting.close();
    expect(asked[1]).toMatchObject({ question: 'Yes.', channelRef: asked[0]?.channelRef });
  });

  it.each(['Okay, Eara.', 'Eara, okay.', 'Okay, thanks, Eara.', 'Era, yes please.'])(
    'counts as "%s", a while later too',
    async (yes) => {
      const { say, asked, meeting } = await proposed();
      await wait(10_000);
      await say(SARA, yes);
      meeting.close();
      expect(asked[1]?.channelRef).toBe(asked[0]?.channelRef);
    },
  );

  it.each(['Perfect, send it.', 'Sounds good.', 'Looks good to me.', 'Yes go ahead and send it.'])(
    'counts as "%s"',
    async (yes) => {
      const { say, asked, meeting } = await proposed();
      await say(SARA, yes);
      meeting.close();
      expect(asked[1]).toMatchObject({ question: yes, channelRef: asked[0]?.channelRef });
    },
  );

  it.each([false, true])(
    'still counts after a remark to the others (someone else was talking: %s)',
    async (isTalkedOver) => {
      const { say, startTalking, said, asked, meeting } = await proposed();
      const before = [...said];
      if (isTalkedOver) startTalking(OMAR);
      await say(SARA, 'I think Friday works better for the demo.');
      expect(said).toEqual(before);
      expect(asked).toHaveLength(1);

      await say(OMAR, 'Same here.');
      await aPause();
      await say(SARA, 'Eara, yes.');
      meeting.close();
      expect(asked[1]).toMatchObject({ question: 'yes.', channelRef: asked[0]?.channelRef });
    },
  );

  it.each(['Eara, make it Friday.', 'Make it Friday instead.'])(
    'is not what "%s" is, and it hears about that too',
    async (line) => {
      const { say, asked, meeting } = await proposed();
      await say(SARA, line);
      meeting.close();
      expect(asked[1]?.channelRef).toBe(asked[0]?.channelRef);
    },
  );

  it('counts when only the model could tell that it was for Eara', async () => {
    const { say, check, asked, meeting } = await proposed();
    await wait(10_000);
    check.isForEara = true;
    await say(SARA, 'Dira, yes, go ahead and send it.');
    meeting.close();
    expect(asked[1]).toMatchObject({
      question: 'Dira, yes, go ahead and send it.',
      channelRef: asked[0]?.channelRef,
    });
  });

  it('is asked for again when others spoke during a line only the model could place', async () => {
    const { say, startTalking, check, said, asked, meeting } = await proposed();
    await wait(10_000);
    check.isForEara = true;
    startTalking(OMAR);
    await say(SARA, 'Dira, yes, go ahead and send it.');
    meeting.close();
    expect(said.at(-1)).toBe(PHRASES.whoSaidThat('Sara'));
    expect(asked).toHaveLength(1);
  });

  it.each([
    ['went quiet', null],
    ['thanked Eara', 'Thanks, Eara.'],
  ])('counts when they %s while the question was being posted', async (_what, line) => {
    const { say, finish, startTalking, chat, posted, asked, meeting } = await inAMeeting();
    await say(SARA, TELL_LINA);
    await finish(reply(PROPOSAL, 'needs_approval'));
    startTalking(OMAR);
    await wait(13_000);
    chat.delayMs = 12_000;
    await say(SARA, 'Eara, who owns billing?');
    startTalking(OMAR);
    await wait(3_000);
    if (line !== null) await say(SARA, line);
    await wait(12_000);
    expect(posted).toHaveLength(1);
    await say(OMAR, 'Anyway.');
    await aPause();
    await say(SARA, 'Eara, yes.');
    meeting.close();
    expect(asked[1]?.channelRef).toBe(asked[0]?.channelRef);
  });

  it('counts when it is put as a question', async () => {
    const { say, asked, meeting } = await proposed();
    await say(SARA, 'Yes, can you send it?');
    meeting.close();
    expect(asked[1]?.channelRef).toBe(asked[0]?.channelRef);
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

  it('goes to the one thing it asked, and the next is asked only after', async () => {
    const { say, finishAt, said, asked, meeting } = await inAMeeting();
    await say(SARA, TELL_LINA);
    await say(SARA, 'Eara, tell Omar the price went up.');
    await finishAt(0, reply('First message. Shall I?', 'needs_approval'));
    await finishAt(1, reply('Second message. Shall I?', 'needs_approval'));
    await wait(30_000);
    expect(said.at(-1)).toBe('Sara, First message. Shall I?');

    await say(SARA, 'Eara, yes.');
    expect(asked[2]?.channelRef).toBe(asked[0]?.channelRef);
    await aPause();
    expect(said.at(-1)).toBe('Sara, Second message. Shall I?');
    await say(SARA, 'Yes.');
    meeting.close();
    expect(asked[3]?.channelRef).toBe(asked[1]?.channelRef);
  });

  it('says how to answer when it could only ask in the chat', async () => {
    const { say, finish, startTalking, posted, asked, meeting } = await inAMeeting();
    await say(SARA, TELL_LINA);
    startTalking(OMAR);
    await finish(reply(PROPOSAL, 'needs_approval'));
    await wait(16_000);
    expect(posted).toEqual([`Sara, ${PROPOSAL} ${PHRASES.howToAnswer('Eara')}`]);

    await say(OMAR, 'Anyway.');
    await wait(10_000);
    await say(SARA, 'Eara, yes.');
    meeting.close();
    expect(asked[1]).toMatchObject({ question: 'yes.', channelRef: asked[0]?.channelRef });
  });

  it('is asked for out loud when the chat never got the question', async () => {
    const { say, finish, startTalking, chat, said, asked, meeting } = await inAMeeting();
    await say(SARA, TELL_LINA);
    startTalking(OMAR);
    chat.fails = true;
    await finish(reply(PROPOSAL, 'needs_approval'));
    await wait(16_000);
    expect(said).not.toContain(`Sara, ${PROPOSAL}`);

    await say(OMAR, 'Anyway.');
    await aPause();
    expect(said.at(-1)).toBe(`Sara, ${PROPOSAL}`);
    await say(SARA, 'Yes.');
    meeting.close();
    expect(asked[1]?.channelRef).toBe(asked[0]?.channelRef);
  });

  it('is asked for as before when someone left meanwhile', async () => {
    const { say, leave, asked, meeting } = await proposed();
    leave(OMAR);
    await wait(10);
    await say(SARA, 'Eara, yes.');
    meeting.close();
    // The run is only found again with the same listeners.
    expect(asked[1]?.scope).toEqual(asked[0]?.scope);
  });

  it('counts after someone left in the middle of a sentence', async () => {
    const { say, finish, startTalking, leave, said, asked, meeting } = await inAMeeting();
    await say(SARA, TELL_LINA);
    startTalking(OMAR);
    await wait(500);
    leave(OMAR);
    await finish(reply(PROPOSAL, 'needs_approval'));
    await aPause();
    expect(said.at(-1)).toBe(`Sara, ${PROPOSAL}`);
    await say(SARA, 'Yes.');
    meeting.close();
    expect(asked[1]?.question).toBe('Yes.');
  });

  it('is asked for again when more than one voice was heard', async () => {
    const { say, startTalking, said, asked, meeting } = await proposed();
    startTalking(OMAR);
    await say(SARA, 'Yes.');
    meeting.close();
    expect(said.at(-1)).toBe(PHRASES.whoSaidThat('Sara'));
    expect(asked).toHaveLength(1);
  });

  it('is never said to have failed when it may have gone out', async () => {
    const { say, finish, said, meeting } = await proposed();
    await say(SARA, 'Yes.');
    await finish(new EaraError('unavailable', 'down'));
    await aPause();
    meeting.close();
    expect(said.at(-1)).toBe(PHRASES.unsure);
  });

  it('is not what "no" was, so a failure after one changed nothing', async () => {
    const { say, finish, said, meeting } = await proposed();
    await say(SARA, 'No.');
    await finish(new EaraError('unavailable', 'down'));
    await aPause();
    meeting.close();
    expect(said.at(-1)).toBe(PHRASES.failed);
  });

  it('can still be dropped with "never mind" while it is only another wish', async () => {
    const { say, said, asked, meeting } = await proposed();
    await say(SARA, 'Make it Friday instead.');
    await say(SARA, 'Eara, never mind.');
    meeting.close();
    expect(asked[1]?.signal?.aborted).toBe(true);
    expect(said.at(-1)).toBe(PHRASES.dropped);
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
    expect(said.at(-1)).toBe(PHRASES.listenersChanged);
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
    expect(posted).toEqual([PHRASES.listenersChanged]);
    expect([...said, ...posted].join(' ')).not.toMatch(/March|finished/);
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
    expect([...said, ...posted]).toContain(PHRASES.doneBefore('Sara'));
    expect([...said, ...posted].join(' ')).not.toContain('on its way');
  });

  it.each(['No.', 'Make it Friday instead.'])(
    'drops what came of "%s", which was not a yes',
    async (line) => {
      const { join, say, finish, said, asked, meeting } = await proposed();
      await say(SARA, line);
      join(3);
      await finish(reply('Okay, I left it.'));
      await wait(20_000);
      meeting.close();
      expect(asked[1]?.signal?.aborted).toBe(true);
      expect(said.at(-1)).toBe(PHRASES.listenersChanged);
      expect(said).not.toContain(PHRASES.doneBefore('Sara'));
    },
  );

  it.each([
    ['asks something else', reply('Which Lina?', 'needs_clarification'), PHRASES.listenersChanged],
    ['fails', new EaraError('unavailable', 'down'), PHRASES.unsure],
  ])('never says it is done when a yes %s', async (_what, result, says) => {
    const { join, say, finish, said, meeting } = await proposed();
    await say(SARA, 'Yes.');
    join(3);
    await finish(result);
    await wait(20_000);
    meeting.close();
    expect(said.at(-1)).toBe(says);
    expect(said).not.toContain(PHRASES.doneBefore('Sara'));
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
