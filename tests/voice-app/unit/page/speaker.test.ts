import { expect, it } from 'vitest';
// @ts-expect-error the page is plain JavaScript, as the bot's browser runs it
import { createSpeaker } from '../../../../apps/voice/src/page/audio/speaker.js';

const SECOND = new Uint8Array(32_000).buffer;

/** The browser's audio, on a clock the test moves. */
function open() {
  const playing: { endsAt: number; onended?: () => void }[] = [];
  const node = () => ({ connect: () => {}, gain: { setValueAtTime() {}, setTargetAtTime() {} } });
  const context = {
    currentTime: 0,
    sampleRate: 16_000,
    createGain: node,
    createAnalyser: node,
    createBuffer: (_channels: number, samples: number) => ({
      duration: samples / 16_000,
      copyToChannel: () => {},
    }),
    createBufferSource: () => {
      const source = {
        buffer: { duration: 0 },
        endsAt: 0,
        connect: () => {},
        stop: () => {},
        start: (at: number) => {
          source.endsAt = at + source.buffer.duration;
          playing.push(source);
        },
      };
      return source;
    },
  };
  const events: (string | number)[] = [];
  const speaker = createSpeaker(context, {
    onState: () => {},
    onPlayback: (event: string) => events.push(event),
    onPlayed: (id: number) => events.push(id),
  });
  speaker.expect();
  const wait = (seconds: number) => {
    context.currentTime += seconds;
    for (const source of playing.splice(0)) {
      if (source.endsAt <= context.currentTime) source.onended?.();
      else playing.push(source);
    }
  };
  return { speaker, events, wait };
}

it('reports a mark once everything before it was played, and not in a gap', () => {
  const { speaker, events, wait } = open();
  speaker.receive(SECOND);
  wait(2);
  expect(events).toEqual(['started', 'ended']);
  speaker.receive(SECOND);
  speaker.mark(1);
  expect(events).toEqual(['started', 'ended', 'started']);
  wait(2);
  expect(events).toEqual(['started', 'ended', 'started', 'ended', 1]);
});

it('says once that it holds the sound back for someone who is talking, and keeps the mark', () => {
  const { speaker, events, wait } = open();
  speaker.yieldToRoom();
  speaker.receive(SECOND);
  speaker.receive(SECOND);
  speaker.mark(1);
  expect(events).toEqual(['heldBack']);
  speaker.resume();
  wait(3);
  expect(events).toEqual(['heldBack', 'started', 'ended', 1]);
});

it('never reports a mark that was stopped', () => {
  const { speaker, events, wait } = open();
  speaker.receive(SECOND);
  speaker.mark(1);
  speaker.stop();
  speaker.expect();
  speaker.receive(SECOND);
  speaker.mark(2);
  wait(2);
  expect(events).toEqual(['started', 'stopped', 'started', 'ended', 2]);
});
