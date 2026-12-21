/** The wait before retry `retry` (from 0): doubling from `baseMs`, half again either way at random. */
export const backoffMs = (retry: number, baseMs: number, random: () => number): number =>
  baseMs * 2 ** retry * (0.5 + random());

/** Waits `ms`, or less if the run is cut off first. */
export function pause(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal.addEventListener('abort', done, { once: true });
  });
}
