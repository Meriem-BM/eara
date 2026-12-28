import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { joined, SAMPLE_RATE } from './sound.ts';

// Runs the page Eara shows in a meeting, as it is, outside a browser: only the parts of the
// browser it uses are stood in for. What it plays is kept, with when it was heard.

const PAGE = pathToFileURL(join(import.meta.dirname, '../../../apps/voice/src/page/main.js')).href;

interface Played {
  startsAt: number;
  endsAt: number;
  samples: Float32Array;
}

export interface EaraPage {
  hear(frame: Float32Array): void;
  /** When Eara began to be heard after this moment, or null. */
  startedAfter(at: number): number | null;
  /** When what Eara said last ends, or null when it said nothing. */
  lastHeardAt(): number | null;
  isHeard(): boolean;
  heardBetween(from: number, to: number): Float32Array;
}

let opened = 0;
let opening: Promise<unknown> = Promise.resolve();

/** One at a time: a page finds its browser in Node's globals, which all of them share. */
export function openPage(origin: string, session: string): Promise<EaraPage> {
  const page = opening.then(() => open(origin, session));
  opening = page;
  return page;
}

async function open(origin: string, session: string): Promise<EaraPage> {
  const sound = createSound();
  Object.assign(globalThis, {
    document: { body: { dataset: {} }, querySelector: () => ({ style: {} }) },
    location: { ...urlParts(origin), search: `?session=${session}`, reload: () => {} },
    requestAnimationFrame: () => 0,
    AudioContext: sound.Context,
    AudioWorkletNode: Capture,
  });
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia: async () => ({}) },
  });
  // A new address each time, or Node would give back the page that is already running.
  opened += 1;
  await import(`${PAGE}?page=${opened}`);
  return sound.page;
}

const urlParts = (origin: string) => {
  const { protocol, host } = new URL(origin);
  return { protocol, host };
};

/** Stands in for the audio thread, and gives its frames to the context it was made in. */
class Capture {
  port: { onmessage: ((event: { data: Float32Array }) => void) | null } = { onmessage: null };

  constructor(context: { capture: Capture | null }) {
    context.capture = this;
  }
}

function createSound() {
  const startedAt = performance.now();
  const played: Played[] = [];
  let context: { capture: Capture | null } | null = null;

  const node = () => ({
    connect: () => {},
    gain: { setValueAtTime: () => {}, setTargetAtTime: () => {} },
    getFloatTimeDomainData: () => {},
  });

  class Source {
    buffer = { duration: 0, samples: new Float32Array(0) };
    onended = () => {};
    connect = () => {};
    private entry: Played | null = null;
    private timer: NodeJS.Timeout | undefined;

    start(seconds: number) {
      const startsAt = startedAt + seconds * 1_000;
      const endsAt = startsAt + this.buffer.duration * 1_000;
      this.entry = { startsAt, endsAt, samples: this.buffer.samples };
      played.push(this.entry);
      this.timer = setTimeout(() => this.onended(), endsAt - performance.now());
    }

    stop() {
      clearTimeout(this.timer);
      if (this.entry === null) return;
      this.entry.endsAt = Math.max(
        this.entry.startsAt,
        Math.min(this.entry.endsAt, performance.now()),
      );
      setTimeout(() => this.onended());
    }
  }

  class Context {
    capture: Capture | null = null;
    sampleRate = SAMPLE_RATE;
    state = 'running';
    destination = {};
    audioWorklet = { addModule: async () => {} };
    createGain = node;
    createAnalyser = node;
    createMediaStreamSource = node;
    createBufferSource = () => new Source();

    constructor() {
      context = this;
    }

    get currentTime() {
      return (performance.now() - startedAt) / 1_000;
    }

    createBuffer(_channels: number, length: number) {
      const samples = new Float32Array(length);
      return {
        duration: length / SAMPLE_RATE,
        samples,
        copyToChannel: (from: Float32Array) => samples.set(from),
      };
    }
  }

  const audible = () => played.filter(({ startsAt, endsAt }) => endsAt > startsAt);

  const page: EaraPage = {
    hear: (frame) => context?.capture?.port.onmessage?.({ data: frame }),
    startedAfter: (at) => audible().find(({ startsAt }) => startsAt >= at)?.startsAt ?? null,
    lastHeardAt: () => audible().at(-1)?.endsAt ?? null,
    isHeard: () => {
      const now = performance.now();
      return audible().some(({ startsAt, endsAt }) => startsAt <= now && now < endsAt);
    },
    heardBetween: (from, to) =>
      joined(
        audible()
          .filter(({ startsAt }) => startsAt >= from && startsAt < to)
          .map(({ startsAt, endsAt, samples }) =>
            samples.slice(0, Math.round(((endsAt - startsAt) / 1_000) * SAMPLE_RATE)),
          ),
      ),
  };

  return { Context, page };
}
