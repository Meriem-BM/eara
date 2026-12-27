export const FLOOR = {
  tickMs: 50,
  /** The person who asked has been quiet this long: the exchange is over. */
  yieldAfterMs: 8_000,
  /** Voiced time over Eara that makes a real interruption, not an "mm". */
  interruptAfterMs: 500,
};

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
  /**
   * Past this, Eara says "one sec". Searches take 0.7–1.6 s on live calls: saying it
   * before each sounded like Eara checking things nobody asked it to check.
   */
  oneSecAfterMs: 1_500,
  /** Audio already on its way when Eara stops: the next answer can't speak sooner. */
  dropAfterStopMs: 400,
};

export const ROOM = {
  /**
   * Recall connects within a second of starting to record. When a connection fails it waits
   * three seconds to try again, so a later one may have missed who came before it.
   */
  connectedWithinMs: 2_500,
  recentMs: 5 * 60_000,
  /** The transcriber takes more, but each extra name weakens the others. */
  maxKeyterms: 100,
};
