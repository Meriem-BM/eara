import { ANSWER } from '../../common/constants/limits.ts';

export interface PlaybackDeps {
  voice: { say(text: string): void; flush(): void; clear(): void };
  page: {
    audio(pcm: Uint8Array): void;
    /** A new piece of speech starts: the page may play it (after a stop it drops audio). */
    burst(label: 'filler' | 'answer'): void;
    stop(): void;
  };
}

export function createPlayback({
  voice,
  page,
  onSound,
}: PlaybackDeps & {
  /** Something reached the people in the meeting. */
  onSound(): void;
}) {
  const play = (pcm: Uint8Array) => {
    page.audio(pcm);
    onSound();
  };

  let state: 'off' | 'held' | 'heard' = 'off';
  let held: Uint8Array[] = [];
  let dropping = false;
  let dropTimer: NodeJS.Timeout | undefined;

  return {
    start: (heard: boolean) => {
      state = heard ? 'heard' : 'held';
      held = [];
    },

    isHeld: () => state === 'held',

    release: () => {
      state = 'heard';
      for (const pcm of held) play(pcm);
      held = [];
    },

    burst: (label: 'filler' | 'answer') => page.burst(label),

    say: (text: string) => {
      voice.say(text);
      voice.flush();
    },

    receive: (pcm: Uint8Array) => {
      if (dropping || state === 'off') return;
      if (state === 'heard') play(pcm);
      else held.push(pcm);
    },

    stop: () => {
      state = 'off';
      voice.clear();
      page.stop();
      dropping = true;
      clearTimeout(dropTimer);
      dropTimer = setTimeout(() => {
        dropping = false;
      }, ANSWER.dropAfterStopMs);
    },
  };
}
