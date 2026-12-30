/** Work that people were told is under way, and that has to end before the app may stop. */
export function createUnfinished() {
  const running = new Set<Promise<unknown>>();

  return {
    add: <T>(work: Promise<T>): Promise<T> => {
      running.add(work);
      const ended = () => running.delete(work);
      work.then(ended, ended);
      return work;
    },

    /** Waits until it all ended, or for `maxMs`. Gives how much of it was still running. */
    end: async (maxMs: number): Promise<number> => {
      let timer: NodeJS.Timeout | undefined;
      const tooLong = new Promise((resolve) => {
        timer = setTimeout(resolve, maxMs);
      });
      await Promise.race([Promise.allSettled([...running]), tooLong]);
      clearTimeout(timer);
      return running.size;
    },
  };
}
