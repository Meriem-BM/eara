import type { EvalClock } from '../types/wiring.ts';

/** Set to a moment of the story, then it runs on, so each step takes the time it takes. */
export function createStoryClock(): EvalClock {
  let current = new Date();
  let setAt = performance.now();
  return {
    now: () => new Date(current.getTime() + Math.round(performance.now() - setAt)),
    set: (date) => {
      current = date;
      setAt = performance.now();
    },
  };
}
