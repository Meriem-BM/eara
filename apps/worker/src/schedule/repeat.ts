import { logError } from '@eara/config';
import { errorCode } from '../common/errors/code.ts';
import type { Loop } from '../common/types/schedule.ts';

/**
 * Runs a pass over and over, never two at once. One that fails (the database is down)
 * is logged and tried again. `stop` lets the pass running now finish.
 */
export function repeat({ name, everyMs, pass }: Loop): { stop(): Promise<void> } {
  let stopping = false;
  let timer: NodeJS.Timeout | undefined;
  let running = Promise.resolve();

  const run = async () => {
    let more = false;
    try {
      more = await pass();
    } catch (error) {
      logError('pass failed', { loop: name, error: errorCode(error) });
    }
    if (!stopping) timer = setTimeout(start, more ? 0 : everyMs);
  };
  const start = () => {
    running = run();
  };
  start();

  return {
    stop: () => {
      stopping = true;
      clearTimeout(timer);
      return running;
    },
  };
}
