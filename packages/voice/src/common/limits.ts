export const DEFAULT_LIMITS = {
  floor: {
    tickMs: 50,
    /** In a group: the person who asked has been quiet this long, so the exchange is over. */
    yieldAfterMs: 8_000,
    /** Voiced time over the assistant that makes a real interruption, not an "mm". */
    interruptAfterMs: 500,
    /** "What did we agree?", a pause, "Nova?": the name still belongs to the question. */
    nameAfterWithinMs: 4_000,
    /** Voices heard this long before a turn is noticed may be part of it. */
    heardBeforeTurnMs: 1_500,
  },

  addressCheck: {
    /** "Nova." then a pause, then the question: read as one line within this. */
    joinWithinMs: 4_000,
    joinMaxWords: 2,
    minWords: 3,
    rememberedLines: 6,
  },

  answer: {
    /** In a group, "Nova," and a pause is not a question yet. */
    minWords: 2,
    /** Enough of a question to start searching while the rest is said. */
    searchFromWords: 3,
    /** Past this, it says "one sec". Said before every answer, it sounds like a machine. */
    oneSecAfterMs: 1_500,
    /** Audio already on its way when it stops: the next answer can't speak sooner. */
    dropAfterStopMs: 400,
    /** Nothing was heard of it in this time, with nobody talking: the sound got lost. */
    soundWithinMs: 3_000,
  },

  background: {
    tickMs: 200,
    /** Quiet for this long is a pause, and not a breath. */
    pauseMs: 1_000,
    /** No pause in this time: the answer is shown instead, where it can be. */
    showAfterMs: 15_000,
    /** Cut off after this long, most of it was heard, so it isn't said from the start again. */
    mostHeardMs: 4_000,
    /** After this, a "yes" is about something else. */
    awaitReplyMs: 2 * 60_000,
    maxPerPerson: 3,
  },
};

export type VoiceLimits = typeof DEFAULT_LIMITS;
export type FloorLimits = VoiceLimits['floor'];
