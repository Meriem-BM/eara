export const NOT_YET = 'not_yet';

/** The job came too early. It is tried again soon, and that doesn't count as a failed try. */
export class NotYetError extends Error {
  override name = NOT_YET;
}
