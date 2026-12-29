import type { AgentRunTrace } from '@eara/core';
import type { AgentOutcome } from '../types/agent-outcome.ts';

/** What evals keep of an agent run: no words, only how it went. */
export const outcomeOf = ({ finish, metrics, steps }: AgentRunTrace): AgentOutcome => ({
  finish,
  firstLookups: firstLookups(steps),
  metrics,
});

/** The tools run after the first model step that looked anything up (its plan aside). */
function firstLookups(steps: AgentRunTrace['steps']): string[] {
  const lookups: string[] = [];
  for (const step of steps) {
    if (step.kind === 'model' && lookups.length > 0) break;
    if (step.kind === 'tool' && step.tool !== 'plan') lookups.push(step.tool);
  }
  return lookups;
}
