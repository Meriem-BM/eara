import { APICallError } from 'ai';

export const MAX_RETRIES = 2;
const RETRY_DELAY_MS = 1_000;

export interface RetryOptions {
  /** Per attempt: a stuck attempt is abandoned and retried. */
  timeoutMs: number;
  /** First backoff; doubles each retry. Tests shorten it. */
  retryDelayMs?: number | undefined;
  /** At most MAX_RETRIES. Live voice sets 0: an answer late by a retry is too late to say. */
  retries?: number | undefined;
  /** The caller's own end: once aborted, nothing more is tried. */
  signal?: AbortSignal | undefined;
}

/** A fresh timeout lets a subsequent attempt recover from a stalled request. */
export async function withRetries<T>(
  options: RetryOptions,
  attempt: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  for (let tries = 0; ; tries += 1) {
    try {
      const timeout = AbortSignal.timeout(options.timeoutMs);
      const { signal } = options;
      return await attempt(signal === undefined ? timeout : AbortSignal.any([timeout, signal]));
    } catch (error) {
      const last = tries >= Math.min(options.retries ?? MAX_RETRIES, MAX_RETRIES);
      if (last || options.signal?.aborted === true || !isRetryable(error)) {
        if (APICallError.isInstance(error)) {
          const status = error.statusCode;
          const detail = status === undefined ? '' : ` (HTTP ${status})`;
          // SDK errors retain prompts and response bodies.
          throw new Error(`Model provider request failed${detail}`);
        }
        throw error;
      }
      await sleep((options.retryDelayMs ?? RETRY_DELAY_MS) * 2 ** tries);
    }
  }
}

const isRetryable = (error: unknown) =>
  (error instanceof Error && error.name === 'TimeoutError') ||
  (APICallError.isInstance(error) && error.isRetryable);

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
