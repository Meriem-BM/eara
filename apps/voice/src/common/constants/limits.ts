export const ROOM = {
  /**
   * Recall connects within a second of starting to record. When a connection fails it waits
   * three seconds to try again, so one that comes sooner is the first. A later one may have missed
   * who came before it.
   */
  connectedWithinMs: 3_000,
  /** What was said this long ago can still be asked about. */
  recentMs: 60 * 60_000,
  /** How often a meeting checks that the company still has time left today. */
  timeCheckMs: 2 * 60_000,
  /** The transcriber takes more, but each extra name weakens the others. */
  maxKeyterms: 100,
  /** How much of the meeting the agent reads with a request. */
  linesForAgent: 40,
};
