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
  /** An outside service (the model, the calendar) isn't answering right now, but may later. */
  'unavailable',
  /** Too many questions for now: a later one is answered. */
  'limit_reached',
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

/** Whose limit on questions was reached. */
export type QuestionLimit = 'minute' | 'person' | 'company' | 'everyone';

const LIMIT_MESSAGES: Record<QuestionLimit, string> = {
  minute: "You're asking faster than I can answer. Give me a minute, then ask me again.",
  person: "You've asked me all you can today. Ask me again after midnight UTC.",
  company: 'Your company has asked me all it can today. Ask me again after midnight UTC.',
  everyone: "I've answered all I can today. Ask me again after midnight UTC.",
};

/** A question over a limit. Its message is written for the person who asked. */
export class LimitReached extends EaraError {
  readonly limit: QuestionLimit;

  constructor(limit: QuestionLimit) {
    super('limit_reached', LIMIT_MESSAGES[limit]);
    this.limit = limit;
  }
}

export function isEaraError(error: unknown): error is EaraError {
  return error instanceof EaraError;
}
