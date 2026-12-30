import { createPlayback } from '@voice/answer/playback.ts';
import { expect, it } from 'vitest';

const SOUND = new Uint8Array([1]);

function setUp() {
  const marks: number[] = [];
  const playback = createPlayback({
    speech: { say: () => {}, clear: () => {} },
    output: { audio: () => {}, mark: (id) => marks.push(id), stop: () => {} },
    dropAfterStopMs: 0,
    onSound: () => {},
  });
  return { playback, marks };
}

it('marks the end only once all of it is written and all its sound has come', () => {
  const { playback, marks } = setUp();
  playback.start(true);
  playback.say('I will send Lina this.');
  playback.receive(SOUND);
  playback.spoken();
  expect(marks).toEqual([]);
  playback.say('Shall I go ahead?');
  playback.whole();
  playback.receive(SOUND);
  expect(marks).toEqual([]);
  playback.spoken();
  expect(marks).toHaveLength(1);
});

it('never marks what made no sound', () => {
  const { playback, marks } = setUp();
  playback.start(true);
  playback.say('Shall I go ahead?');
  playback.whole();
  playback.spoken();
  expect(marks).toEqual([]);
});

it('takes a late mark of something else for what it is', () => {
  const { playback, marks } = setUp();
  for (let time = 0; time < 2; time += 1) {
    playback.start(true);
    playback.say('Shall I go ahead?');
    playback.whole();
    playback.receive(SOUND);
    playback.spoken();
  }
  const [first = 0, second = 0] = marks;
  expect(playback.played(first)).toBe(false);
  expect(playback.played(second)).toBe(true);
});
