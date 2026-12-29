// How Eara calls an outside service: a time limit, a few tries, and no error that could
// name a URL, which can hold a secret.

/** How a client reaches its service. Tests pass their own fetch, and a sleep that doesn't wait. */
export interface HttpOptions {
  fetch(url: string, init: RequestInit): Promise<Response>;
  timeoutMs?: number;
  /** Waits between tries. */
  sleep?(ms: number): Promise<void>;
}

const MAX_RETRIES = 2;
const BACKOFF_MS = 500;
const TIMEOUT_MS = 15_000;

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Runs `attempt` again, after a wait, while `again` says so. Gives the last result either way. */
export async function retry<T>(
  attempt: () => Promise<T>,
  again: (result: T) => boolean,
  sleep: HttpOptions['sleep'] = wait,
): Promise<T> {
  for (let retries = 0; ; retries += 1) {
    const result = await attempt();
    if (retries === MAX_RETRIES || !again(result)) return result;
    await sleep(BACKOFF_MS * 2 ** retries);
  }
}

/**
 * One request. Null when it didn't complete (network, timeout): the error is dropped,
 * because it names the URL, which can hold a secret.
 */
export async function send(
  http: HttpOptions,
  url: string,
  init: RequestInit,
): Promise<Response | null> {
  try {
    const signal = AbortSignal.timeout(http.timeoutMs ?? TIMEOUT_MS);
    return await http.fetch(url, { ...init, signal });
  } catch {
    return null;
  }
}

/** The service took the request or refused it. A rate limit or a server error is neither. */
export const isFinal = (response: Response | null): response is Response =>
  response !== null && response.status !== 429 && response.status < 500;

/**
 * A request, sent again until it gets a final response. One that timed out may have arrived, so a
 * chat message can appear twice, which is better than losing a reply.
 */
export const request = (http: HttpOptions, url: string, init: RequestInit) =>
  retry(
    () => send(http, url, init),
    (response) => !isFinal(response),
    http.sleep,
  );

/** The body, or null when it isn't JSON. */
export const jsonOf = (response: Response): Promise<unknown> => response.json().catch(() => null);
