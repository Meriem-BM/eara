/** A refusal from the API, by its code: not_found, conflict, forbidden, ... */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(`The API answered ${status} (${code})`);
  }
}

const hasStatus = (error: unknown, status: number): boolean =>
  error instanceof ApiError && error.status === status;

/** The API answers 404 for what doesn't exist yet, or isn't set up on this server. */
export async function orNull<T>(call: Promise<T>): Promise<T | null> {
  try {
    return await call;
  } catch (error) {
    if (hasStatus(error, 404)) return null;
    throw error;
  }
}

/** Why the API said no, or null when it went through. A failure on its side is thrown. */
export async function refusalOf(call: Promise<unknown>): Promise<ApiError | null> {
  try {
    await call;
    return null;
  } catch (error) {
    if (error instanceof ApiError && error.status < 500) return error;
    throw error;
  }
}

const MESSAGES: Record<string, string> = {
  invalid_input: 'Some fields look wrong. Check them and try again.',
  forbidden: 'Only the person who hired the assistant can do this.',
};

/** One short sentence for a form, never the API's own wording. */
export function messageFor(error: unknown, byCode: Record<string, string> = {}): string {
  const known = error instanceof ApiError ? { ...MESSAGES, ...byCode }[error.code] : undefined;
  if (known === undefined) logUnexpected(error);
  return known ?? 'Something went wrong on our side. Try again in a moment.';
}

/** The person only sees a general sentence, so the server's log keeps what kind it was. */
function logUnexpected(error: unknown): void {
  const name = error instanceof Error ? error.name : 'unknown';
  const code = error instanceof ApiError ? error.code : undefined;
  console.error('form failed', { name, code });
}
