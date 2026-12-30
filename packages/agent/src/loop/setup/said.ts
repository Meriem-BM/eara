import type { AgentRequest, RecentTurn } from '@eara/core';
import type { Evidence } from '../types/answer.ts';
import type { FirstMessage } from '../types/steps.ts';

// A chat is only read into memory once it goes quiet. Until then, what people wrote in it can be
// cited from the chat itself. Whoever reads the reply already saw all of it.

/** The chat so far, each message someone wrote with a ref. */
export function citableChat(
  evidence: Evidence,
  { recentMessages = [], asOf }: Pick<AgentRequest, 'recentMessages' | 'asOf'>,
  turns: readonly RecentTurn[],
): Pick<FirstMessage, 'recentMessages' | 'earlierTurns'> {
  const refFor = (id: string, text: string): string | null => {
    // They ask about an earlier day, before any of this was said.
    if (asOf !== undefined) return null;
    return evidence.add([{ type: 'said', id, text }])[0]?.ref ?? null;
  };

  return {
    recentMessages: recentMessages.map((line, index) => ({
      ...line,
      ref: line.fromApp ? null : refFor(`message-${index}`, line.text),
    })),
    // Only their own words. What we answered may have been wrong.
    earlierTurns: turns.map((turn, index) => ({
      ...turn,
      ref: refFor(`turn-${index}`, turn.question),
    })),
  };
}
