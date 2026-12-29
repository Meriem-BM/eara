import { FRAME_MS, FRAME_SAMPLES } from '../constants/sound.ts';
import type { EaraPage } from '../types/live.ts';
import { noise } from './sound.ts';

/** Plays every voice and noise into the page, 20 ms at a time, talking over each other or not. */
export function createRoomSound(page: EaraPage, noiseLevel: number) {
  const startedAt = performance.now();
  let sent = 0;
  let playing: { samples: Float32Array; at: number }[] = [];

  const timer = setInterval(() => {
    while (sent * FRAME_MS <= performance.now() - startedAt) {
      const frame = noise(FRAME_MS, noiseLevel);
      for (const clip of playing) {
        for (const [index, sample] of clip.samples
          .subarray(clip.at, clip.at + FRAME_SAMPLES)
          .entries()) {
          frame[index] = (frame[index] ?? 0) + sample;
        }
        clip.at += FRAME_SAMPLES;
      }
      playing = playing.filter(({ samples, at }) => at < samples.length);
      page.hear(frame);
      sent += 1;
    }
  }, FRAME_MS / 2);

  return {
    play: (samples: Float32Array) => {
      playing.push({ samples, at: 0 });
    },
    close: () => clearInterval(timer),
  };
}
