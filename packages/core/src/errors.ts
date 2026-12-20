/** Fixed codes for expected failures. The API maps each code to an HTTP status. */
export const ERROR_CODES = [
  'invalid_input',
  'not_found',
  'unauthenticated',
  'forbidden',
  'conflict',
  'model_output_invalid',
  /** A channel (Telegram, email) could not be reached or refused what we sent. */
  'channel_unavailable',
  /** An outside service (the model, the calendar) isn't answering right now; later may work. */
  'unavailable',
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

/**
 * An expected failure. Messages must never contain user content or secrets:
 * they are returned to callers and may be logged.
 */
export class EaraError extends Error {
  readonly code: ErrorCode;

  constructor(code: ErrorCode, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'EaraError';
    this.code = code;
  }
}

export function isEaraError(error: unknown): error is EaraError {
  return error instanceof EaraError;
}
