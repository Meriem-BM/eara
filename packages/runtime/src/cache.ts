import type { ToolCall } from './types/model.ts';

/**
 * Remembers what a run's reads returned, so the same read isn't done twice. It lasts for one
 * request and is never saved.
 */
export interface CallCache<Outcome> {
  get(call: ToolCall): Outcome | undefined;
  set(call: ToolCall, outcome: Outcome): void;
  /** Used after a change, because it may affect what was read. */
  clear(): void;
}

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

const keyOf = ({ name, input }: ToolCall): string => `${name}\u0000${JSON.stringify(input)}`;
