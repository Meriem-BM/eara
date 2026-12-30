import type { PlaybackEvent } from '@eara/voice';

const PLAYS_MS = 300;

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
    /** Only half the sound comes, and the rest this much later. */
    gapMs: 0,
    /** No sound comes at all. */
    isSilent: false,
  };
  let speaking: NodeJS.Timeout[] = [];
  let queue: Uint8Array[] = [];
  let playing: NodeJS.Timeout | undefined;
  let marks: number[] = [];

  function playNext() {
    playing = setTimeout(() => {
      const [line = 0, isLast] = queue.shift() ?? [];
      if (isLast === 1) heard.push(said[line] ?? '');
      if (queue.length > 0) playNext();
      else {
        report.playback('ended');
        reportMarks();
      }
    }, PLAYS_MS);
  }

  function reportMarks() {
    const reached = marks;
    marks = [];
    for (const id of reached) report.played(id);
  }

  return {
    said,
    heard,
    settings,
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
        report.playback('started');
        playNext();
      },
      mark: (id: number) => {
        marks.push(id);
        if (queue.length === 0) reportMarks();
      },
      stop: () => {
        clearTimeout(playing);
        marks = [];
        if (queue.length === 0) return;
        queue = [];
        report.playback('stopped');
      },
    },
  };
}
