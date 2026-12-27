import { logError, logInfo } from '@eara/config';
import { type ErrorCode, isEaraError, LimitReached } from '@eara/core';
import type { ErrorHandler } from 'hono';
import { routePath } from 'hono/route';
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
  limit_reached: 429,
};

/** The one place errors are logged. Responses never carry stack traces. */
export const handleError: ErrorHandler = (error, c) => {
  if (isEaraError(error)) {
    const status = STATUS_BY_CODE[error.code];
    // Something outside failed us. Worth seeing, by its code and route alone.
    if (status >= 500) {
      logError('outside service failed', { route: routePath(c), code: error.code });
    }
    if (error instanceof LimitReached) {
      const log = error.limit === 'everyone' ? logError : logInfo;
      log('question limit reached', { limit: error.limit });
    }
    return c.json({ error: { code: error.code, message: error.message } }, status);
  }
  // The route's pattern, not the path: a path can carry a secret (an invite code).
  logError('unhandled', { route: routePath(c), error: error.name });
  return c.json({ error: { code: 'internal', message: 'Internal error' } }, 500);
};
