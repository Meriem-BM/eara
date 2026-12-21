import type { ToolCall } from '../model/chat-model.ts';

/**
 * What a run's reads returned, by tool and input: the same read again is served from
 * here, not run. Only for this request, and never saved; emptied once anything changed.
 */
export interface CallCache<Outcome> {
  get(call: ToolCall): Outcome | undefined;
  set(call: ToolCall, outcome: Outcome): void;
  clear(): void;
}

const keyOf = (call: ToolCall): string => `${call.name}\u0000${JSON.stringify(call.input)}`;

export function createCallCache<Outcome>(): CallCache<Outcome> {
  const outcomes = new Map<string, Outcome>();
  return {
    get: (call) => outcomes.get(keyOf(call)),
    set: (call, outcome) => {
      outcomes.set(keyOf(call), outcome);
    },
    clear: () => outcomes.clear(),
  };
}
