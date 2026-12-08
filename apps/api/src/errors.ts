import { type ErrorCode, isEaraError } from '@eara/core';
import type { ErrorHandler } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';

const STATUS_BY_CODE: Record<ErrorCode, ContentfulStatusCode> = {
  invalid_input: 400,
  unauthenticated: 401,
  forbidden: 403,
  not_found: 404,
  conflict: 409,
  model_output_invalid: 502,
};

/** The one place errors are logged. Responses never carry stack traces. */
export const handleError: ErrorHandler = (error, c) => {
  if (isEaraError(error)) {
    return c.json(
      { error: { code: error.code, message: error.message } },
      STATUS_BY_CODE[error.code],
    );
  }
  console.error(
    JSON.stringify({ level: 'error', msg: 'unhandled', path: c.req.path, error: error.name }),
  );
  return c.json({ error: { code: 'internal', message: 'Internal error' } }, 500);
};
