import type { PlaybackDeps } from '../types/answer.ts';

// One thing it says, from the first word to the last sound. It was heard only once a mark sent after
// its last sound comes back: a silence before that may be a gap.

export function createPlayback({
  speech,
  output,
  dropAfterStopMs,
  onSound,
}: PlaybackDeps & {
  dropAfterStopMs: number;
  /** Something reached the people listening. */
  onSound(): void;
}) {
  let state: 'off' | 'held' | 'heard' = 'off';
  let held: Uint8Array[] = [];
  /** Its mark. A late one of something said before has another number. */
  let id = 0;
  /** Pieces whose sound hasn't all come. */
  let toCome = 0;
  let hasWords = false;
  let hasSound = false;
  /** Nothing more is written. */
  let isWhole = false;
  let isMarked = false;
  /** When it last got any closer to being heard. */
  let movedAt = 0;
  /** Its sound arrived, and waits until a noise is over. */
  let isHeldBack = false;

  let dropping = false;
  /** Said while old sound is dropped: its first words would be dropped too. */
  let waiting: string[] = [];
  let dropTimer: ReturnType<typeof setTimeout> | undefined;

  function play(sound: Uint8Array) {
    hasSound = true;
    output.audio(sound);
    onSound();
  }

  function markIfDone() {
    if (state !== 'heard' || !isWhole || toCome > 0 || !hasSound || isMarked) return;
    isMarked = true;
    output.mark(id);
  }

  return {
    start: (heard: boolean) => {
      state = heard ? 'heard' : 'held';
      held = [];
      id += 1;
      toCome = 0;
      hasWords = false;
      hasSound = false;
      isWhole = false;
      isMarked = false;
      isHeldBack = false;
    },

    isHeld: () => state === 'held',

    release: () => {
      state = 'heard';
      movedAt = Date.now();
      for (const sound of held) play(sound);
      held = [];
      markIfDone();
    },

    burst: (label: 'filler' | 'answer') => output.burst?.(label),

    say: (text: string) => {
      hasWords = true;
      toCome += 1;
      movedAt = Date.now();
      if (dropping) waiting.push(text);
      else speech.say(text);
    },

    whole: () => {
      isWhole = true;
      markIfDone();
    },

    receive: (sound: Uint8Array) => {
      if (dropping || state === 'off') return;
      movedAt = Date.now();
      if (state === 'heard') play(sound);
      else held.push(sound);
    },

    spoken: () => {
      if (dropping || toCome === 0) return;
      toCome -= 1;
      movedAt = Date.now();
      markIfDone();
    },

    /** True when this was the last of what it says now. */
    played: (mark: number): boolean => {
      if (state === 'off' || !isMarked || mark !== id) return false;
      state = 'off';
      return true;
    },

    /** Some of it is still on its way to people's ears. */
    isUnderWay: () => state !== 'off' && hasWords,

    movedAt: () => movedAt,

    heldBack: (is: boolean) => {
      isHeldBack = is;
    },

    isHeldBack: () => isHeldBack,

    stop: () => {
      state = 'off';
      waiting = [];
      speech.clear();
      output.stop();
      dropping = true;
      clearTimeout(dropTimer);
      dropTimer = setTimeout(() => {
        dropping = false;
        for (const text of waiting) speech.say(text);
        waiting = [];
      }, dropAfterStopMs);
    },
  };
}
