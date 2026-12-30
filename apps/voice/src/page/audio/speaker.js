import { loudnessOf } from './detector.js';

const FULL_VOLUME = 1;
const LOW_VOLUME = 0.2;

/**
 * Plays Eara's voice with manners: never starts over someone, gets quieter when someone
 * makes a sound, and drops everything on `stop`.
 */
export function createSpeaker(context, { onState, onPlayback, onPlayed }) {
  const volume = context.createGain();
  const meter = context.createAnalyser();
  volume.connect(context.destination);
  volume.connect(meter);
  const recent = new Float32Array(512);

  const sources = new Set();
  let endsAt = 0;
  let playing = false;
  let quieter = false;
  let roomTalking = false;
  let accepting = true;
  let held = [];
  /** Each follows the last sound of something Eara said. */
  let marks = [];
  let leftover = new Uint8Array(0);

  /** Chunks can split a 2-byte sample: the odd byte waits for the next chunk. */
  function toSamples(chunk) {
    const bytes = new Uint8Array(leftover.length + chunk.byteLength);
    bytes.set(leftover);
    bytes.set(new Uint8Array(chunk), leftover.length);
    const wholeSamples = Math.floor(bytes.length / 2);
    leftover = bytes.slice(wholeSamples * 2);
    return new Int16Array(bytes.buffer, 0, wholeSamples);
  }

  function play(samples) {
    const buffer = context.createBuffer(1, samples.length, context.sampleRate);
    buffer.copyToChannel(
      Float32Array.from(samples, (sample) => sample / 32_768),
      0,
    );
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(volume);
    source.onended = () => finish(source);
    sources.add(source);

    const startsAt = Math.max(context.currentTime + 0.01, endsAt);
    source.start(startsAt);
    endsAt = startsAt + buffer.duration;
    if (!playing) {
      playing = true;
      onState('speaking');
      onPlayback('started');
    }
  }

  function finish(source) {
    sources.delete(source);
    if (!playing || sources.size > 0 || context.currentTime < endsAt - 0.005) return;
    playing = false;
    onState('listening');
    onPlayback('ended');
    reportMarks();
  }

  function reportMarks() {
    if (playing || held.length > 0) return;
    const reached = marks;
    marks = [];
    for (const id of reached) onPlayed(id);
  }

  return {
    isPlaying: () => playing,

    /** How loud Eara is right now, from 0 to 1. */
    loudness: () => {
      if (!playing) return 0;
      meter.getFloatTimeDomainData(recent);
      return Math.min(1, loudnessOf(recent) * 6);
    },

    /** New speech is coming: after a `stop`, audio is ignored until then. */
    expect: () => {
      accepting = true;
    },

    receive: (chunk) => {
      if (!accepting) return;
      const samples = toSamples(chunk);
      if (samples.length === 0) return;
      if (playing || (!roomTalking && held.length === 0)) {
        play(samples);
        return;
      }
      if (held.length === 0) onPlayback('heldBack');
      held.push(samples);
    },

    /** Reported once everything received before it was played. */
    mark: (id) => {
      if (!accepting) return;
      marks.push(id);
      reportMarks();
    },

    stop: () => {
      accepting = false;
      held = [];
      marks = [];
      leftover = new Uint8Array(0);
      for (const source of sources) source.stop();
      sources.clear();
      endsAt = 0;
      if (playing) onPlayback('stopped');
      playing = false;
      quieter = false;
      volume.gain.setValueAtTime(FULL_VOLUME, context.currentTime);
      onState('listening');
    },

    /** Someone started talking. */
    yieldToRoom: () => {
      roomTalking = true;
      if (!playing || quieter) return;
      quieter = true;
      volume.gain.setTargetAtTime(LOW_VOLUME, context.currentTime, 0.015);
      onState('ducked');
    },

    /** The room is quiet again: say what was held back, at full volume. */
    resume: () => {
      roomTalking = false;
      const waiting = held;
      held = [];
      for (const samples of waiting) play(samples);
      if (!quieter) return;
      quieter = false;
      volume.gain.setTargetAtTime(FULL_VOLUME, context.currentTime, 0.03);
      if (playing) onState('speaking');
    },
  };
}
