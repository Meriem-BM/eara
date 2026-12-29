export const FLOOR = {
  tickMs: 50,
  /** The person who asked has been quiet this long: the exchange is over. */
  yieldAfterMs: 8_000,
  /** Voiced time over Eara that makes a real interruption, not an "mm". */
  interruptAfterMs: 500,
};

/** "What did we agree?", a pause, "Eara?": the name still belongs to the question. */
export const NAME_AFTER_WITHIN_MS = 4_000;

export const ADDRESS_CHECK = {
  /** "Eara." then a pause, then the question: read as one line within this. */
  joinWithinMs: 4_000,
  joinMaxWords: 2,
  minWords: 3,
  rememberedLines: 6,
};

export const ANSWER = {
  /** "Eara," and a pause is not a question yet. */
  minWords: 2,
  /** Enough of a question to start searching while the rest is said. */
  searchFromWords: 3,
  /**
   * Past this, Eara says "one sec". Said before every answer, it sounded like Eara checking
   * things nobody asked it to check.
   */
  oneSecAfterMs: 1_500,
  /** Audio already on its way when Eara stops: the next answer can't speak sooner. */
  dropAfterStopMs: 400,
};

export const BACKGROUND = {
  tickMs: 200,
  /** Quiet for this long is a pause, and not a breath. */
  pauseMs: 1_000,
  /** What Eara said is on its way to the meeting: it isn't quiet yet. */
  soundWithinMs: 3_000,
  /** No pause in this time: the answer goes to the chat instead. */
  postAfterMs: 15_000,
  /** After this, a "yes" is about something else. */
  awaitReplyMs: 2 * 60_000,
  maxPerPerson: 3,
  /** How much of the meeting the agent reads with a request. */
  recentLines: 40,
};

/** Voices heard this long before a turn is noticed may be part of it. */
export const HEARD_BEFORE_TURN_MS = 1_500;

export const ROOM = {
  /**
   * Recall connects within a second of starting to record. When a connection fails it waits
   * three seconds to try again, so a later one may have missed who came before it.
   */
  connectedWithinMs: 2_500,
  /** What was said this long ago can still be asked about. */
  recentMs: 60 * 60_000,
  /** How often a meeting checks that the company still has time left today. */
  timeCheckMs: 2 * 60_000,
  /** The transcriber takes more, but each extra name weakens the others. */
  maxKeyterms: 100,
};
