import type { AgentOutcome } from '@eara/core';
import { type Completion, fallsShort } from '../evaluate/completion.ts';
import type { Finish } from '../machine.ts';
import type { CheckedReply } from './citations.ts';

// Labels how the run ended, for our logs and for the code that sends the reply.

export function outcomeOf(
  finish: Finish,
  reply: CheckedReply | null,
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

function outcomeOfReply(reply: CheckedReply | null, completion: Completion | null): AgentOutcome {
  if (reply === null) return 'no_reply';
  if (reply.abstained) return 'insufficient_evidence';
  return completion !== null && fallsShort(completion) ? 'partial' : 'answered';
}
