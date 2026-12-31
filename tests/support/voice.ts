import type { PlaybackEvent } from '@eara/voice';

interface Report {
  audio(sound: Uint8Array): void;
  spoken(): void;
  playback(event: PlaybackEvent): void;
  played(id: number): void;
}

/** Text to speech, and the page or phone that plays it, on the fake clock. */
export function fakeVoice(report: Report) {
  const said: string[] = [];
  /** Played to its last sound. */
  const heard: string[] = [];
  const settings = {
    /** From the words to their first sound. */
    delayMs: 100,
    /** How long each sound plays. */
    playsMs: 300,
    /** Only half the sound comes, and the rest this much later. */
    gapMs: 0,
    /** No sound comes at all. */
    isSilent: false,
    /** The page hears a noise, and plays nothing until `playHeldBack`. */
    isNoisy: false,
  };
  let speaking: NodeJS.Timeout[] = [];
  let queue: Uint8Array[] = [];
  let isPlaying = false;
  let playing: NodeJS.Timeout | undefined;
  let marks: number[] = [];

  function playNext() {
    playing = setTimeout(() => {
      const [line = 0, isLast] = queue.shift() ?? [];
      if (isLast === 1) heard.push(said[line] ?? '');
      if (queue.length > 0) playNext();
      else {
        isPlaying = false;
        report.playback('ended');
        reportMarks();
      }
    }, settings.playsMs);
  }

  function reportMarks() {
    const reached = marks;
    marks = [];
    for (const id of reached) report.played(id);
  }

  function play() {
    isPlaying = true;
    report.playback('started');
    playNext();
  }

  return {
    said,
    heard,
    settings,
    /** The noise is over. */
    playHeldBack: () => {
      settings.isNoisy = false;
      if (queue.length > 0) play();
    },
    speech: {
      say: (text: string) => {
        const line = said.push(text) - 1;
        const { delayMs, gapMs, isSilent } = settings;
        if (isSilent) return;
        if (gapMs > 0) {
          speaking.push(setTimeout(() => report.audio(new Uint8Array([line, 0])), delayMs));
        }
        const finish = () => {
          report.audio(new Uint8Array([line, 1]));
          report.spoken();
        };
        speaking.push(setTimeout(finish, delayMs + gapMs));
      },
      clear: () => {
        speaking.forEach(clearTimeout);
        speaking = [];
      },
    },
    output: {
      audio: (sound: Uint8Array) => {
        queue.push(sound);
        if (queue.length > 1) return;
        if (settings.isNoisy) report.playback('heldBack');
        else play();
      },
      mark: (id: number) => {
        marks.push(id);
        if (queue.length === 0) reportMarks();
      },
      stop: () => {
        clearTimeout(playing);
        marks = [];
        queue = [];
        if (isPlaying) report.playback('stopped');
        isPlaying = false;
      },
    },
  };
}
