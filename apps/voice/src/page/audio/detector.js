const FRAME_MS = 20;
/** About -38 dBFS: speech in a cleaned-up meeting mix. */
const VOICE_LOUDNESS = 0.012;
/** In a noisy room a voice is this many times louder than the noise. */
const OVER_NOISE = 2.5;
/** Even over a loud noise, this is a voice. */
const SURELY_VOICE = 0.05;
/** How much of the way to the present sound the noise level moves, each frame. */
const NOISE_RISE = 0.005;
const START_FRAMES = 3;
const END_MS = 300;

/** Tells when someone in the meeting starts talking, for how long, and when they stop. */
export function createDetector({ onStart, onTalking, onEnd }) {
  let talking = false;
  let voicedMs = 0; // actual voice, without the pauses
  let voicedInARow = 0;
  let lastVoiceAt = 0;
  let noise = 0;

  /**
   * A fan or a street is steady, while a voice falls silent between words. So the noise level
   * rises slowly, and drops at once.
   */
  const isVoice = (loudness) => {
    noise = Math.min(loudness, noise + (loudness - noise) * NOISE_RISE);
    return loudness > Math.min(SURELY_VOICE, Math.max(VOICE_LOUDNESS, noise * OVER_NOISE));
  };

  const hearVoice = (now) => {
    lastVoiceAt = now;
    voicedInARow += 1;
    if (talking) {
      voicedMs += FRAME_MS;
    } else if (voicedInARow >= START_FRAMES) {
      talking = true;
      voicedMs = START_FRAMES * FRAME_MS;
      onStart();
    }
  };

  return {
    hear: (frame) => {
      const now = performance.now();
      if (isVoice(loudnessOf(frame))) hearVoice(now);
      else voicedInARow = 0;

      if (talking) onTalking(voicedMs);
      if (talking && now - lastVoiceAt > END_MS) {
        talking = false;
        onEnd();
      }
    },
  };
}

/** Root mean square of the samples: 0 is silence, 1 the loudest there is. */
export function loudnessOf(samples) {
  let sum = 0;
  for (const sample of samples) sum += sample * sample;
  return Math.sqrt(sum / samples.length);
}
