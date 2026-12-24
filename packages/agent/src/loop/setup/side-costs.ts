import type { Spent } from '@eara/runtime';
import type { AgentDeps } from '../deps.ts';

// Counts the cost of small extra model calls, like reading a short reply or looking for hidden
// orders. They count towards the run's cost limit.

type SideCalls = Pick<AgentDeps, 'replies' | 'instructions'>;

/**
 * Returns the same deps, with their extra calls counted. A reply is read before the run
 * exists, so that cost is held until `countOn` is called.
 */
export function countSideCosts<Deps extends SideCalls>(
  deps: Deps,
): { deps: Deps; countOn(spent: Spent): void } {
  const { replies, instructions } = deps;
  let waiting = 0;
  let counted: Spent | null = null;
  const onCost = (costUsd: number) => {
    if (counted === null) waiting += costUsd;
    else counted.costUsd = (counted.costUsd ?? 0) + costUsd;
  };
  return {
    deps: {
      ...deps,
      ...(replies && {
        replies: { version: replies.version, read: (input) => replies.read(input, onCost) },
      }),
      ...(instructions && {
        instructions: {
          version: instructions.version,
          check: (texts, options) => instructions.check(texts, { ...options, onCost }),
        },
      }),
    },
    countOn: (spent) => {
      counted = spent;
      if (waiting > 0) onCost(waiting);
    },
  };
}
