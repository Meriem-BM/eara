import type { Answer, Scope } from '@eara/core';

// Where an answer goes when others can read the conversation. In front of everyone, it may
// use only what all of them may see. What the asker alone may know, they get privately.

export const SENT_PRIVATELY = "I've sent you my answer in a direct message.";
export const CANT_SHARE_HERE = "I can't share that here; I've sent you what I know.";

export interface PlacedAnswer {
  answer: Answer;
  /** Who the answer was made for: the asker, or everyone listening. */
  scope: Scope;
  /** `here` for everyone to read, or to the asker alone. */
  where: 'here' | 'privately';
  /** The others should hear that something can't be shared with them. */
  heldBack: boolean;
}

/**
 * Asks, and says where the answer may go. `listenerIds` is everyone who would read it, the
 * asker included, or null when someone there isn't a member Eara knows.
 */
export async function placeAnswer(
  scope: Scope,
  listenerIds: string[] | null,
  ask: (scope: Scope, where: PlacedAnswer['where']) => Promise<Answer>,
): Promise<PlacedAnswer> {
  if (listenerIds === null) {
    return { answer: await ask(scope, 'privately'), scope, where: 'privately', heldBack: false };
  }
  if (listenerIds.length === 1) {
    return { answer: await ask(scope, 'here'), scope, where: 'here', heldBack: false };
  }

  const everyone = { ...scope, listenerIds };
  const shared = await ask(everyone, 'here');
  const forEveryone = { answer: shared, scope: everyone, where: 'here', heldBack: false } as const;
  if (!shared.abstained) return forEveryone;

  const own = await ask(scope, 'privately');
  if (own.abstained) return forEveryone;
  return { answer: own, scope, where: 'privately', heldBack: true };
}
