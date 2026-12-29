import { SpendingLimitReached } from '../errors/spending-limit.ts';

/** Runs until it is done or the spending limit is reached. False when it stopped early. */
export async function untilLimit(work: () => Promise<void>): Promise<boolean> {
  try {
    await work();
    return true;
  } catch (error) {
    if (!(error instanceof SpendingLimitReached)) throw error;
    console.log(`\n${error.message}`);
    return false;
  }
}
