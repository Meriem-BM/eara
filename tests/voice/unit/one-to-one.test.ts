import type { SpokenReply, Work, WorkResult } from '@eara/voice';
import { createConversation } from '@eara/voice';
import { fakeVoice } from '@support/voice.ts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// A call with one person: no name to say, and nowhere to show text.

const CALLER = 'caller';

function setUp(
  answer: (question: string) => SpokenReply = (question) => plain(`Re: ${question}`),
  writesForMs = 0,
) {
  const asked: string[] = [];
  const works: Work[] = [];
  let finish: (result: WorkResult) => void = () => {};
  const voice = fakeVoice({
    audio: (sound) => call.audio(sound),
    spoken: () => call.spoken(),
    playback: (event) => call.playback(event),
    played: (id) => call.played(id),
  });
  const call = createConversation({
    listeners: { kind: 'one-to-one' },
    search: async () => ({ text: '' }),
    answer: async ({ question }, onPiece) => {
      asked.push(question);
      const reply = answer(question);
      if (reply.text === '') return reply;
      if (writesForMs > 0) await new Promise((resolve) => setTimeout(resolve, writesForMs));
      onPiece(reply.text);
      return reply;
    },
    worker: {
      run: (work) => {
        works.push(work);
        return new Promise((resolve) => {
          finish = resolve;
        });
      },
      nameOf: () => 'Sara',
    },
    speech: voice.speech,
    output: voice.output,
  });
  const say = async (transcript: string) => {
    call.speech(CALLER, true);
    call.turn({ event: 'StartOfTurn', transcript: '' });
    await wait(300);
    call.speech(CALLER, false);
    call.turn({ event: 'EndOfTurn', transcript });
    await wait(1_000);
  };
  return { call, say, ...voice, asked, works, finish: (result: WorkResult) => finish(result) };
}

const plain = (text: string): SpokenReply => ({ text, handOver: null });
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('a call with one person', () => {
  it('answers every line, with no name and however short', async () => {
    const { call, say, asked } = setUp();
    await say('When is my appointment?');
    await say('Tuesday.');
    await say('Yes.');
    call.close();
    expect(asked).toEqual(['When is my appointment?', 'Tuesday.', 'Yes.']);
  });

  it('still listens after a long silence', async () => {
    const { call, say, asked } = setUp();
    await say('When is my appointment?');
    await wait(60_000);
    await say('Can I move it?');
    call.close();
    expect(asked).toEqual(['When is my appointment?', 'Can I move it?']);
  });

  it('leaves an "mm-hm" and a "stop" unanswered', async () => {
    const { call, say, asked } = setUp();
    await say('Mm-hmm.');
    await say('Stop.');
    call.close();
    expect(asked).toEqual([]);
  });

  it('is still answered after a noise that kept the answer from being played', async () => {
    const { call, say, heard, settings, playHeldBack } = setUp();
    settings.isNoisy = true;
    await say('When is my appointment?');
    await wait(20_000);
    playHeldBack();
    await wait(1_000);
    call.close();
    expect(heard).toEqual(['Re: When is my appointment?']);
  });

  it('has nowhere to show a late answer, so it waits for a pause however long', async () => {
    const { call, say, said, finish } = setUp(() => ({
      text: '',
      handOver: { topic: 'the refund' },
    }));
    await say('Where is my refund?');
    call.speech(CALLER, true);
    finish({ kind: 'answer', text: 'It was sent on Monday.' });
    await wait(60_000);
    expect(said).toHaveLength(1);

    call.speech(CALLER, false);
    await wait(2_000);
    call.close();
    expect(said.at(-1)).toBe('About the refund: It was sent on Monday.');
  });

  it('goes on from a yes to what it asked, in the same thread', async () => {
    const { call, say, said, works, finish } = setUp(() => ({
      text: '',
      handOver: { topic: 'your appointment' },
    }));
    await say('Move my appointment to Friday.');
    finish({ kind: 'needs_approval', text: 'Friday at ten is free. Shall I move it?' });
    await wait(5_000);
    expect(said.at(-1)).toBe('Sara, Friday at ten is free. Shall I move it?');

    await say('Yes.');
    call.close();
    expect(works[1]).toMatchObject({ kind: 'reply', question: 'Yes.', thread: works[0]?.thread });
  });

  it('takes any other answer to what it asked, with no name to say', async () => {
    const { call, say, works, finish } = setUp(() => ({
      text: '',
      handOver: { topic: 'your appointment' },
    }));
    await say('Move my appointment to Friday.');
    finish({ kind: 'needs_approval', text: 'Friday at ten is free. Shall I move it?' });
    await wait(5_000);
    await say('Saturday is better.');
    call.close();
    expect(works[1]).toMatchObject({ kind: 'reply', question: 'Saturday is better.' });
  });

  it('no longer takes a yes to what it asked before someone else came on the line', async () => {
    const { call, say, works, finish } = setUp(() => ({
      text: '',
      handOver: { topic: 'your appointment' },
    }));
    await say('Move my appointment to Friday.');
    finish({ kind: 'needs_approval', text: 'Friday at ten is free. Shall I move it?' });
    await wait(5_000);
    call.listenersChanged();
    await wait(5_000);
    await say('Yes.');
    call.close();
    expect(works.map(({ kind }) => kind)).toEqual(['new', 'new']);
  });

  describe('a yes to what it asked', () => {
    const PROPOSAL = 'Friday at ten is free. Shall I move it?';
    const ASKED = `Sara, ${PROPOSAL}`;

    /** It has just started to say it: the first sound comes 100 ms later. */
    async function beingAsked(settings: Partial<ReturnType<typeof fakeVoice>['settings']> = {}) {
      const room = setUp(() => ({ text: '', handOver: { topic: 'your appointment' } }));
      await room.say('Move my appointment to Friday.');
      Object.assign(room.settings, settings);
      room.finish({ kind: 'needs_approval', text: PROPOSAL });
      while (room.said.at(-1) !== ASKED) await wait(10);
      return room;
    }

    const replies = (works: Work[]) => works.filter(({ kind }) => kind === 'reply');

    it('does not count before they heard it', async () => {
      const { call, works } = await beingAsked();
      call.turn({ event: 'EndOfTurn', transcript: 'Yes.' });
      call.close();
      expect(replies(works)).toEqual([]);
    });

    it('does not count when the sound was lost in the middle of it', async () => {
      const { call, works } = await beingAsked();
      await wait(150);
      call.playback('lost');
      call.turn({ event: 'EndOfTurn', transcript: 'Yes.' });
      call.close();
      expect(replies(works)).toEqual([]);
    });

    it('does not count in a gap in the middle of it', async () => {
      const { call, works } = await beingAsked({ gapMs: 1_500 });
      await wait(600);
      call.turn({ event: 'EndOfTurn', transcript: 'Yes.' });
      call.close();
      expect(replies(works)).toEqual([]);
    });

    it('does not count when it was cut off, and it asks once more', async () => {
      const { call, said, works } = await beingAsked();
      await wait(150);
      call.talkedOver(600);
      call.turn({ event: 'Update', transcript: 'Hang on, the dog' });
      call.turn({ event: 'EndOfTurn', transcript: 'Yes.' });
      expect(replies(works)).toEqual([]);

      await wait(10_000);
      call.close();
      expect(said.filter((text) => text === ASKED)).toHaveLength(2);
    });

    it.each([
      // A dropped line is noticed at once, and a missing sound after three seconds.
      ['the line dropped', 2_500],
      ['its sound never came', 10_000],
    ])('counts once it was asked again, after %s', async (why, within) => {
      const { call, say, heard, settings, works } = await beingAsked({ isSilent: true });
      if (why === 'the line dropped') call.playback('lost');
      settings.isSilent = false;
      await wait(within);
      expect(heard.at(-1)).toBe(ASKED);
      await say('Yes.');
      call.close();
      expect(replies(works)).toHaveLength(1);
    });
  });

  describe('what came of work in the background', () => {
    const REFUND = 'About the refund: It was sent on Monday.';
    const answering = (question: string): SpokenReply =>
      question.startsWith('Where')
        ? { text: '', handOver: { topic: 'the refund' } }
        : plain(`Re: ${question}`);

    it('never cuts off an answer that is about to be heard', async () => {
      const { call, say, heard, settings, finish } = setUp(answering, 1_100);
      settings.delayMs = 350;
      await say('Where is my refund?');
      const asking = say('When do you open?');
      await wait(400);
      finish({ kind: 'answer', text: 'It was sent on Monday.' });
      await asking;
      await wait(10_000);
      call.close();
      expect(heard.slice(1)).toEqual(['Re: When do you open?', REFUND]);
    });

    it('is said when the rest of what was held back for a noise never comes', async () => {
      const { call, say, heard, settings, finish, playHeldBack } = setUp(answering);
      Object.assign(settings, { isNoisy: true, gapMs: 60_000 });
      await say('Where is my refund?');
      playHeldBack();
      settings.gapMs = 0;
      finish({ kind: 'answer', text: 'It was sent on Monday.' });
      await wait(10_000);
      call.close();
      expect(heard).toEqual([REFUND]);
    });

    /** It has just started to say it, and no sound of it came yet. */
    async function beingTold() {
      const room = setUp(answering);
      await room.say('Where is my refund?');
      room.settings.delayMs = 600;
      room.finish({ kind: 'answer', text: 'It was sent on Monday.' });
      while (room.said.at(-1) !== REFUND) await wait(10);
      return room;
    }

    it('is said again when a question cut it off', async () => {
      const { call, say, heard } = await beingTold();
      await say('When do you open?');
      await wait(10_000);
      call.close();
      expect(heard.slice(1)).toEqual(['Re: When do you open?', REFUND]);
    });

    it('is not said again after "stop"', async () => {
      const { call, say, said } = await beingTold();
      await say('Stop.');
      await wait(10_000);
      call.close();
      expect(said.filter((text) => text === REFUND)).toHaveLength(1);
    });
  });
});
