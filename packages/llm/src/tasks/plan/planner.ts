import type { QueryPlanner } from '@eara/core';
import { asData } from '@eara/guard';
import { promptOf, type TaskOptions } from '../../runtime/task.ts';
import { PlanWire, toQueryPlan } from './schema.ts';

interface PlannerOptions extends TaskOptions {
  /** Live voice: no thinking, no retries; a plan late enough to retry is too late to use. */
  live?: boolean;
}

export function createPlanner(options: PlannerOptions): QueryPlanner {
  const prompt = promptOf(
    'plan',
    options,
    PlanWire,
    options.live === true ? { retries: 0, reasoningEffort: 'none' } : {},
  );
  return {
    version: prompt.version,
    plan: async (question, now) => {
      const wire = await prompt.run(planningMessage(question, now));
      return toQueryPlan(wire, question);
    },
  };
}

/** The question is user text: delimited, and never in the system prompt. */
function planningMessage(question: string, now: Date): string {
  return [`Now: ${now.toISOString()}`, '', asData('question', question)].join('\n');
}
