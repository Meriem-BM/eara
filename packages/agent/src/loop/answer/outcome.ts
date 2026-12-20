import type { AgentOutcome } from '@eara/core';
import { type Completion, fallsShort } from '../evaluate/completion.ts';
import type { Finish } from '../machine.ts';
import type { CheckedReply } from './citations.ts';

/** How the run ended, from how it finished, what survived the check and what it left undone. */
export function outcomeOf(
  finish: Finish,
  reply: CheckedReply | null,
  completion: Completion | null = null,
): AgentOutcome {
  if (finish.kind === 'out_of_budget') return 'budget_exhausted';
  if (finish.kind === 'escalate') return 'escalated';
  if (finish.kind === 'clarify') return 'needs_clarification';
  if (finish.kind === 'approve') return 'needs_approval';
  if (finish.kind === 'declined') return 'declined';
  if (reply === null) return 'no_reply';
  if (reply.abstained) return 'insufficient_evidence';
  return completion !== null && fallsShort(completion) ? 'partial' : 'answered';
}
