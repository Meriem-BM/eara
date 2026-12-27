// Meeting audio as the page hears it: 16 kHz, one channel, samples from -1 to 1.

export const SAMPLE_RATE = 16_000;
export const FRAME_MS = 20;
export const FRAME_SAMPLES = (SAMPLE_RATE * FRAME_MS) / 1_000;

/** Quieter than this is the silence around a recorded sentence. */
const SILENCE = 0.005;

export const durationMs = (samples: Float32Array): number => (samples.length / SAMPLE_RATE) * 1_000;

export function fromPcm(bytes: Uint8Array): Float32Array {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return Float32Array.from(
    { length: Math.floor(bytes.byteLength / 2) },
    (_, index) => view.getInt16(index * 2, true) / 32_768,
  );
}

export function toPcm(samples: Float32Array): Uint8Array {
  const pcm = Int16Array.from(samples, (sample) => Math.max(-1, Math.min(1, sample)) * 32_767);
  return new Uint8Array(pcm.buffer);
}

/** Without the silence at both ends, so a sentence ends when its last word does. */
export function trimmed(samples: Float32Array): Float32Array {
  const isVoice = (sample: number) => Math.abs(sample) > SILENCE;
  return samples.slice(samples.findIndex(isVoice), samples.findLastIndex(isVoice) + 1);
}

export const louder = (samples: Float32Array, volume: number): Float32Array =>
  samples.map((sample) => sample * volume);

/** Steady noise, like a fan or a street. `loudness` is its root mean square. */
export function noise(ms: number, loudness: number): Float32Array {
  const peak = loudness * Math.sqrt(3);
  return Float32Array.from(
    { length: Math.round((ms / 1_000) * SAMPLE_RATE) },
    () => (Math.random() * 2 - 1) * peak,
  );
}

export function joined(parts: readonly Float32Array[]): Float32Array {
  const whole = new Float32Array(parts.reduce((sum, { length }) => sum + length, 0));
  let at = 0;
  for (const part of parts) {
    whole.set(part, at);
    at += part.length;
  }
  return whole;
}
