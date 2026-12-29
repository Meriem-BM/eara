export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Waits until it is true, or the time is up. */
export async function until(isTrue: () => boolean, withinMs: number): Promise<void> {
  const giveUpAt = performance.now() + withinMs;
  while (!isTrue() && performance.now() < giveUpAt) await sleep(10);
}
