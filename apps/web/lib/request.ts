/** Past this the API isn't coming back: better an error screen than a page that hangs. */
const TIMEOUT_MS = 20_000;

/** A fresh answer from the API, or a TimeoutError once it has taken too long. */
export const request = (url: URL, init: RequestInit, timeoutMs = TIMEOUT_MS): Promise<Response> =>
  fetch(url, { ...init, cache: 'no-store', signal: AbortSignal.timeout(timeoutMs) });
