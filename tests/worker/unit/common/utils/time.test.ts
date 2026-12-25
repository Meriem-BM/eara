import { finishedWithin } from '@worker/common/utils/time.ts';
import { expect, it } from 'vitest';

it('waits for work to finish, but no longer than it may take', async () => {
  expect(await finishedWithin(Promise.resolve('done'), 1_000)).toBe(true);
  expect(await finishedWithin(new Promise(() => {}), 10)).toBe(false);
});
