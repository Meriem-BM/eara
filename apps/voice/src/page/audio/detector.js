const FRAME_MS = 20;
/** About -38 dBFS: speech in a cleaned-up meeting mix. */
const VOICE_LOUDNESS = 0.012;
const START_FRAMES = 3;
const END_MS = 300;

/** Tells when someone in the meeting starts talking, for how long, and when they stop. */
export function createDetector({ onStart, onTalking, onEnd }) {
  let talking = false;
  let voicedMs = 0; // actual voice, without the pauses
  let voicedInARow = 0;
  let lastVoiceAt = 0;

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
      if (loudnessOf(frame) > VOICE_LOUDNESS) hearVoice(now);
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
