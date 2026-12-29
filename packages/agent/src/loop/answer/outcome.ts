import type { AgentOutcome } from '@eara/core';
import { fallsShort } from '../evaluate/completion.ts';
import type { Finish } from '../machine.ts';
import type { CheckedReply } from '../types/answer.ts';
import type { Completion } from '../types/goal.ts';

// Labels how the run ended, for our logs and for the code that sends the reply.

export function outcomeOf(
  finish: Finish,
  reply: CheckedReply,
  completion: Completion | null = null,
): AgentOutcome {
  switch (finish.kind) {
    case 'out_of_budget':
      return 'budget_exhausted';
    case 'escalate':
      return 'escalated';
    case 'clarify':
      return 'needs_clarification';
    case 'approve':
      return 'needs_approval';
    case 'declined':
      return 'declined';
    default:
      return outcomeOfReply(reply, completion);
  }
}

function outcomeOfReply(reply: CheckedReply, completion: Completion | null): AgentOutcome {
  if (reply.abstained) return 'insufficient_evidence';
  return completion !== null && fallsShort(completion) ? 'partial' : 'answered';
}
