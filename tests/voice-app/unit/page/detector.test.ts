import { afterEach, beforeEach, expect, it, vi } from 'vitest';
// @ts-expect-error the page is plain JavaScript, as the bot's browser runs it
import { createDetector } from '../../../../apps/voice/src/page/audio/detector.js';

const FRAME_MS = 20;

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

function listen() {
  const heard: string[] = [];
  const detector = createDetector({
    onStart: () => heard.push('start'),
    onTalking: () => {},
    onEnd: () => heard.push('end'),
  });
  const hear = (loudness: number, ms: number) => {
    for (let passed = 0; passed < ms; passed += FRAME_MS) {
      vi.advanceTimersByTime(FRAME_MS);
      detector.hear(new Float32Array(320).fill(loudness));
    }
  };
  return { heard, hear };
}

it('gets used to a steady noise, and still hears a voice over it', () => {
  const { heard, hear } = listen();
  hear(0.015, 6_000);
  expect(heard).toEqual(['start', 'end']);
  hear(0.1, 400);
  expect(heard).toEqual(['start', 'end', 'start']);
});
