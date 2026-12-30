import type { Spent } from '@eara/runtime';
import type { AgentDeps } from '../deps.ts';

// Counts the cost of extra model calls, like reading a short reply, looking for hidden orders or
// writing a follow-up. They count towards the run's cost limit.

type SideCalls = Pick<AgentDeps, 'replies' | 'instructions' | 'followUps'>;

/**
 * Returns the same deps, with their extra calls counted. A reply is read before the run
 * exists, so that cost is held until `countOn` is called.
 */
export function countSideCosts<Deps extends SideCalls>(
  deps: Deps,
): { deps: Deps; countOn(spent: Spent): void } {
  const { replies, instructions, followUps } = deps;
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
      ...(followUps && {
        followUps: {
          writer: {
            version: followUps.writer.version,
            write: (input) => followUps.writer.write(input, onCost),
          },
          chooser: {
            version: followUps.chooser.version,
            choose: (input) => followUps.chooser.choose(input, onCost),
          },
        },
      }),
    },
    countOn: (spent) => {
      counted = spent;
      if (waiting > 0) onCost(waiting);
    },
  };
}
