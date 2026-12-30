/** One answer, timed. No words. */
export interface AnswerTiming {
  /**
   * `answered` was written to the end and began to be heard. `cut_off` was stopped before that but
   * after a first sound, `dropped` before any. `failed` ended in a "sorry".
   */
  outcome: 'answered' | 'cut_off' | 'dropped' | 'failed';
  askedAt: Date;
  endedAt: Date;
  /** From the end of the question to the first sound, a "one sec" included. */
  firstSoundMs: number | null;
  searchMs: number | null;
  /** From what was found to the first words of the answer. */
  firstWordsMs: number | null;
  saidOneSec: boolean;
  /** Null when nothing was looked up, or it didn't get that far. */
  found: boolean | null;
}

/**
 * Times one answer, and reports it once. `asked` is null while the person may still go on: an
 * answer prepared for a question that was never finished isn't reported.
 */
export function createStopwatch(asked: number | null, onEnded?: (timing: AnswerTiming) => void) {
  const startedAt = Date.now();
  let askedAt = asked;
  let foundAt: number | null = null;
  let wordsAt: number | null = null;
  let soundAt: number | null = null;
  let found: boolean | null = null;
  let saidOneSec = false;
  let written = false;
  let isReported = false;

  function end(outcome: AnswerTiming['outcome']) {
    if (askedAt === null || isReported) return;
    isReported = true;
    onEnded?.({
      outcome,
      askedAt: new Date(askedAt),
      endedAt: new Date(),
      firstSoundMs: since(askedAt, soundAt),
      searchMs: found === null ? null : since(startedAt, foundAt),
      firstWordsMs: since(foundAt, wordsAt),
      saidOneSec,
      found,
    });
  }

  /** It counts as answered once it is both written and heard, whichever comes last. */
  const endIfDone = () => {
    if (written && soundAt !== null) end('answered');
  };

  return {
    askedAt: () => askedAt,

    asked: () => {
      askedAt ??= Date.now();
    },

    /** Null when nothing was looked up. */
    found: (result: boolean | null) => {
      foundAt = Date.now();
      // Looked up again: the first words of the last try don't count.
      wordsAt = null;
      found = result;
    },

    oneSec: () => {
      saidOneSec = true;
    },

    words: () => {
      wordsAt ??= Date.now();
    },

    sound: () => {
      soundAt ??= Date.now();
      endIfDone();
    },

    written: () => {
      written = true;
      endIfDone();
    },

    stopped: () => end(soundAt === null ? 'dropped' : 'cut_off'),

    failed: () => end('failed'),
  };
}

const since = (from: number | null, to: number | null): number | null =>
  from === null || to === null ? null : to - from;

export type Stopwatch = ReturnType<typeof createStopwatch>;
