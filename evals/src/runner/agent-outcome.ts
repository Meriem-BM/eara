import type { AgentRunTrace } from '@eara/core';
import type { AgentOutcome } from '../scoring/metrics.ts';

/** What evals keep of an agent run: no words, only how it went. */
export function outcomeOf(run: AgentRunTrace): AgentOutcome {
  return { finish: run.finish, firstLookups: firstLookups(run), metrics: run.metrics };
}

/** The tools run after the first model step that looked anything up (its plan aside). */
function firstLookups(run: AgentRunTrace): string[] {
  let current: string[] = [];
  for (const step of run.steps) {
    if (step.kind === 'model') {
      if (current.length > 0) return current;
      current = [];
    } else if (step.kind === 'tool' && step.tool !== 'plan') {
      current.push(step.tool);
    }
  }
  return current;
}
