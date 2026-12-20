import type { AgentOutcome } from '@eara/core';
import type { Finish } from '../machine.ts';
import type { CheckedReply } from './citations.ts';

/** How the run ended, from how it finished and what survived the check. */
export function outcomeOf(finish: Finish, reply: CheckedReply | null): AgentOutcome {
  if (finish.kind === 'out_of_budget') return 'budget_exhausted';
  if (reply === null) return 'no_reply';
  return reply.abstained ? 'insufficient_evidence' : 'answered';
}
