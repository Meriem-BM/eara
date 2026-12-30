import { createAnswerFlow } from '@voice/answer/flow.ts';
import { type AnswerTiming, createStopwatch } from '@voice/answer/timing.ts';
import { DEFAULT_LIMITS } from '@voice/common/limits.ts';
import { DEFAULT_PHRASES } from '@voice/common/phrases.ts';
import { createNameMatcher } from '@voice/hearing/name.ts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const FOUND = { text: 'Omar Said owns the billing migration.' };
const name = createNameMatcher({
  kind: 'group',
  assistant: { name: 'Eara' },
  names: new Set(),
});

/** Records what reaches the meeting, and lets a test decide how long the search takes. */
function setUp(searchMs: number, failing = false) {
  const searches: string[] = [];
  const said: string[] = [];
  const heard: Uint8Array[] = [];
  const answered: string[] = [];
  const failed: unknown[] = [];
  const ended: AnswerTiming[] = [];
  const told: string[] = [];
  const flow = createAnswerFlow({
    search: (question) => {
      searches.push(question);
      return new Promise<typeof FOUND>((resolve, reject) =>
        setTimeout(() => (failing ? reject(new Error('timeout')) : resolve(FOUND)), searchMs),
      );
    },
    answer: async ({ found }, onPiece) => {
      answered.push(found?.text ?? '');
      onPiece('Omar owns it.');
      return { text: 'Omar owns it.', handOver: null };
    },
    name,
    limits: DEFAULT_LIMITS.answer,
    phrases: DEFAULT_PHRASES,
    speech: { say: (text) => said.push(text), clear: () => said.push('<clear>') },
    output: { audio: (sound) => heard.push(sound), mark: () => {}, stop: () => {} },
    onHandedOver: () => {},
    onAnswered: ({ question }) => told.push(question),
    onFailed: (error) => failed.push(error),
    onEnded: (timing) => ended.push(timing),
  });
  return { flow, searches, said, heard, answered, failed, ended, told };
}
const settle = () => vi.advanceTimersByTimeAsync(3_000);

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('answering', () => {
  it('searches on the early end of turn, once when the question is unchanged, and answers from what it found', async () => {
    const { flow, searches, answered } = setUp(200);
    flow.turn('EagerEndOfTurn', 'Eara, who owns the billing migration?', 'sara');
    flow.turn('EndOfTurn', 'Eara, who owns the billing migration?', 'sara');
    await settle();
    expect(searches).toEqual(['who owns the billing migration?']);
    expect(answered).toEqual([FOUND.text]);
  });

  it('starts to search while the person is still talking', async () => {
    const { flow, searches, answered } = setUp(200);
    flow.turn('Update', 'Eara, who owns', 'sara');
    flow.turn('Update', 'Eara, who owns the billing migration?', 'sara');
    await vi.advanceTimersByTimeAsync(200);
    flow.turn('EndOfTurn', 'Eara, who owns the billing migration?', 'sara');
    await vi.advanceTimersByTimeAsync(0);
    expect(searches).toEqual(['who owns the billing migration?']);
    expect(answered).toEqual([FOUND.text]);
  });

  it('searches again when the question changed after the early end of turn', async () => {
    const { flow, searches } = setUp(0);
    flow.turn('EagerEndOfTurn', 'Eara, who owns billing?', 'sara');
    flow.turn('EndOfTurn', 'Eara, who owns billing and the onboarding emails?', 'sara');
    await settle();
    expect(searches).toEqual(['who owns billing?', 'who owns billing and the onboarding emails?']);
  });

  it('prepares on an early end of turn, speaks once the turn ends, and drops it if the speaker goes on', async () => {
    const spoken = setUp(0);
    spoken.flow.turn('EagerEndOfTurn', 'Eara, who owns billing?', 'sara');
    await settle();
    spoken.flow.speech(new Uint8Array([1]));
    expect(spoken.heard).toEqual([]);
    spoken.flow.turn('EndOfTurn', 'Eara, who owns billing?', 'sara');
    expect(spoken.heard).toEqual([new Uint8Array([1])]);

    const dropped = setUp(0);
    dropped.flow.turn('EagerEndOfTurn', 'Eara, who owns billing?', 'sara');
    await settle();
    dropped.flow.speech(new Uint8Array([1]));
    dropped.flow.turn('TurnResumed', 'Eara, who owns billing', 'sara');
    dropped.flow.speech(new Uint8Array([2]));
    expect(dropped.heard).toEqual([]);
    expect(dropped.said.at(-1)).toBe('<clear>');
  });

  it('tells the app about a prepared answer only once it is heard', async () => {
    const { flow, told } = setUp(0);
    flow.turn('EagerEndOfTurn', 'Eara, what did we agree with Fernway?', 'sara');
    await settle();
    flow.turn('TurnResumed', 'Eara, what did we agree with Fernway', 'sara');
    const question = 'Eara, what did we agree with Fernway about payments?';
    flow.turn('EagerEndOfTurn', question, 'sara');
    await settle();
    expect(told).toEqual([]);
    flow.turn('EndOfTurn', question, 'sara');
    expect(told).toEqual(['what did we agree with Fernway about payments?']);
  });

  it('says "one sec" only when the search is still going 1.5 s after the question', async () => {
    const slow = setUp(2_000);
    slow.flow.turn('EndOfTurn', 'Eara, who owns billing?', 'sara');
    await settle();
    expect(slow.said).toHaveLength(2);
    expect(slow.said[1]).toBe('Omar owns it.');

    const quick = setUp(1_200);
    quick.flow.turn('EndOfTurn', 'Eara, who owns billing?', 'sara');
    await settle();
    expect(quick.said).toEqual(['Omar owns it.']);
  });

  it('does not say the same "one sec" line twice in a row', async () => {
    const slow = setUp(2_000);
    slow.flow.turn('EndOfTurn', 'Eara, who owns billing?', 'sara');
    await settle();
    slow.flow.turn('EndOfTurn', 'Eara, and the emails?', 'sara');
    await settle();
    const fillers = slow.said.filter((line) => line !== 'Omar owns it.' && line !== '<clear>');
    expect(fillers).toHaveLength(2);
    expect(fillers[0]).not.toBe(fillers[1]);
  });

  it('says nothing when it is stopped during the search', async () => {
    const { flow, answered, said } = setUp(1_000);
    flow.turn('EndOfTurn', 'Eara, who owns billing?', 'sara');
    flow.cancel();
    await settle();
    expect(answered).toEqual([]);
    expect(said).toEqual(['<clear>']);
  });

  it('says sorry and goes on when the search fails', async () => {
    const { flow, searches, said, heard, answered, failed } = setUp(200, true);
    flow.turn('EndOfTurn', 'Eara, who owns billing?', 'sara');
    await settle();
    expect(answered).toEqual([]);
    expect(said).toHaveLength(1);
    expect(said[0]).toMatch(/sorry/i);
    expect(failed).toHaveLength(1);
    flow.speech(new Uint8Array([1]));
    expect(heard).toEqual([new Uint8Array([1])]);

    flow.turn('EndOfTurn', 'Eara, who owns billing?', 'sara');
    await settle();
    expect(searches).toHaveLength(2);
  });

  it('answers thanks and goodbyes at once, with no search and no "one sec"', async () => {
    const { flow, searches, said, answered } = setUp(1_200);
    flow.turn('EndOfTurn', 'Eara, thank you, bye.', 'sara');
    await settle();
    expect(searches).toEqual([]);
    expect(answered).toEqual(['']);
    expect(said).toEqual(['Omar owns it.']);
  });

  it('times each question once, from its end to the first sound', async () => {
    const { flow, ended } = setUp(200);
    flow.turn('EagerEndOfTurn', 'Eara, who owns billing?', 'sara');
    flow.turn('TurnResumed', 'Eara, who owns billing', 'sara');
    flow.turn('EndOfTurn', 'Eara, who owns billing?', 'sara');
    // Someone joins, so it starts again for the same question.
    flow.startOver(Promise.resolve());
    await vi.advanceTimersByTimeAsync(900);
    flow.speech(new Uint8Array([1]));
    expect(ended).toEqual([
      expect.objectContaining({ outcome: 'answered', firstSoundMs: 900, found: true }),
    ]);
  });

  it('times the first words from the search they came from', () => {
    const ended: AnswerTiming[] = [];
    const watch = createStopwatch(Date.now(), (timing) => ended.push(timing));
    watch.found(true);
    watch.words();
    vi.advanceTimersByTime(100);
    // Someone joined, so it is looked up again.
    watch.found(true);
    vi.advanceTimersByTime(30);
    watch.words();
    watch.stopped();
    expect(ended[0]?.firstWordsMs).toBe(30);
  });

  it('drops late audio after every stop, however close together they are', async () => {
    const { flow, heard } = setUp(0);
    flow.turn('EndOfTurn', 'Eara, who owns billing?', 'sara');
    flow.cancel();
    await vi.advanceTimersByTimeAsync(300);
    flow.turn('EndOfTurn', 'Eara, who owns billing?', 'sara');
    flow.cancel();
    flow.turn('EndOfTurn', 'Eara, who owns billing?', 'sara');
    await vi.advanceTimersByTimeAsync(200);
    flow.speech(new Uint8Array([1]));
    expect(heard).toEqual([]);
  });

  it('is heard from its first word when it says something right after an answer', async () => {
    const { flow, said, heard } = setUp(0);
    flow.turn('EndOfTurn', 'Eara, who owns billing?', 'sara');
    await settle();
    flow.announce('Lina, the launch moved.');
    while (said.at(-1) !== 'Lina, the launch moved.') await vi.advanceTimersByTimeAsync(10);
    flow.speech(new Uint8Array([7]));
    expect(heard).toEqual([new Uint8Array([7])]);
  });
});
