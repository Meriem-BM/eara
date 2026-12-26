import { setTimeout as sleep } from 'node:timers/promises';
import { APICallError } from 'ai';
import { z } from 'zod';
import { type FailureReason, PromptError, RequestRefusedError } from './errors.ts';

export const MAX_RETRIES = 2;
const RETRY_DELAY_MS = 1_000;

export interface RetryOptions {
  /** Per attempt: a stuck attempt is abandoned and retried. */
  timeoutMs: number;
  /** First backoff; doubles each retry. Tests shorten it. */
  retryDelayMs?: number | undefined;
  /** At most MAX_RETRIES. 0 where an answer late by a retry is too late (live voice). */
  retries?: number | undefined;
  /** The caller's own end: once aborted, nothing more is tried. */
  signal?: AbortSignal | undefined;
}

/**
 * Tries again only what could pass (a timeout, a provider error the SDK marks retryable),
 * each attempt with a fresh timeout, so a stalled request doesn't sink the next.
 */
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
        throw failureOf(error, options);
      }
      // Ends early when the caller gives up. The next try would then fail at once anyway.
      await sleep((options.retryDelayMs ?? RETRY_DELAY_MS) * 2 ** tries, undefined, {
        signal: options.signal,
      }).catch(() => options.signal?.throwIfAborted());
    }
  }
}

/** What the caller is given when no try is left. */
function failureOf(error: unknown, options: RetryOptions): unknown {
  // The caller gave up: its own reason stands.
  if (options.signal?.aborted === true) return error;
  const status = APICallError.isInstance(error) ? error.statusCode : undefined;
  const detail = status === undefined ? '' : ` (HTTP ${status})`;
  // A failure that could pass: worth trying again later.
  if (isRetryable(error)) {
    const message = `The model provider is unavailable${detail}`;
    return new PromptError('unavailable', message, reasonFor(error));
  }
  // SDK errors retain prompts and response bodies.
  if (APICallError.isInstance(error)) {
    return new RequestRefusedError(`Model provider request failed${detail}`, reasonFor(error));
  }
  return error;
}

/** OpenAI answers 429 both for too many calls and for an account with no credit left. */
const NoCredit = z.object({ error: z.object({ code: z.literal('insufficient_quota') }) });

function reasonFor(error: unknown): FailureReason {
  if (!APICallError.isInstance(error)) return 'timeout';
  if (NoCredit.safeParse(error.data).success) return 'no_credit';
  if (error.statusCode === 429) return 'rate_limited';
  if (error.statusCode === 401 || error.statusCode === 403) return 'bad_key';
  return error.isRetryable ? 'provider_down' : 'refused';
}

const isRetryable = (error: unknown) =>
  (error instanceof Error && error.name === 'TimeoutError') ||
  (APICallError.isInstance(error) && error.isRetryable);
