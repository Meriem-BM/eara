import type { ToolCall } from '@eara/core';
import type { ToolOutcome } from '../../tools/definition.ts';

/**
 * What this run's reads returned, by tool and input: the same read again is served from
 * here, not run. Only for this request, and never saved; emptied once anything changed.
 */
export interface CallCache {
  get(call: ToolCall): ToolOutcome | undefined;
  set(call: ToolCall, outcome: ToolOutcome): void;
  clear(): void;
}

const keyOf = (call: ToolCall): string => `${call.name}\u0000${JSON.stringify(call.input)}`;

export function createCallCache(): CallCache {
  const outcomes = new Map<string, ToolOutcome>();
  return {
    get: (call) => outcomes.get(keyOf(call)),
    set: (call, outcome) => {
      outcomes.set(keyOf(call), outcome);
    },
    clear: () => outcomes.clear(),
  };
}
