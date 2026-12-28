import type { SpokenAnswer } from '@eara/core';

/** What the answer itself knows. The meeting adds whose it is. */
export type AnswerTiming = Omit<SpokenAnswer, 'workspaceId' | 'botId'>;

export type Stopwatch = ReturnType<typeof createStopwatch>;

/**
 * Times one answer, and reports it once. `asked` is null while the person may still go on: an
 * answer prepared for a question that was never finished isn't reported.
 */
export function createStopwatch(asked: number | null, onEnded: (timing: AnswerTiming) => void) {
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
    onEnded({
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
