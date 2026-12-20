import { logError } from '@eara/config';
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
  channel_unavailable: 502,
  unavailable: 503,
};

/** The one place errors are logged. Responses never carry stack traces. */
export const handleError: ErrorHandler = (error, c) => {
  if (isEaraError(error)) {
    // An outage is worth seeing, though expected: by its code and route alone.
    if (error.code === 'unavailable') {
      logError('unavailable', { route: c.req.routePath, code: error.code });
    }
    return c.json(
      { error: { code: error.code, message: error.message } },
      STATUS_BY_CODE[error.code],
    );
  }
  // The route's pattern, not the path: a path can carry a secret (an invite code).
  logError('unhandled', { route: c.req.routePath, error: error.name });
  return c.json({ error: { code: 'internal', message: 'Internal error' } }, 500);
};
