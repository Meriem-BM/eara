import type { AgentPlan, RunFinish, RunMetrics, TracedStep, TracedToolStep } from '@eara/core';
import { PlanInput, planTool } from '../tools/plan.ts';

// How a run went, from its steps alone: what it planned against what it did, and how
// its lookups went. Nothing here reads words, so these are kept for every run.

/** Codes the loop itself gives a call it won't run. */
const REFUSED = new Set([
  'unknown_tool',
  'invalid_input',
  'not_offered',
  'too_many_calls',
  'needs_plan',
]);

/** A lookup that ran (whatever it found), as opposed to a plan or a call the loop refused. */
export const isLookup = (step: TracedStep): boolean =>
  step.kind === 'tool' &&
  step.tool !== planTool.name &&
  (step.errorCode === null || !REFUSED.has(step.errorCode));

export function assessRun(
  steps: readonly TracedStep[],
  finish: RunFinish,
  citationsDropped: number,
): { plan: AgentPlan | null; metrics: RunMetrics } {
  const plans = steps.flatMap((step) =>
    step.kind === 'model'
      ? step.calls.flatMap((call) => {
          if (call.name !== planTool.name) return [];
          const parsed = PlanInput.safeParse(call.input);
          return parsed.success ? [parsed.data] : [];
        })
      : [],
  );
  const plan = plans[0] ?? null;
  const tools = steps.filter((step): step is TracedToolStep => step.kind === 'tool');
  const lookups = tools.filter((step) => step.tool !== planTool.name);
  const planned = new Set(plan?.steps.map((step) => step.tool) ?? []);
  const ran = new Set(lookups.map((step) => step.tool));
  const seen = new Set<string>();
  let repeatedLookups = 0;
  for (const step of lookups) {
    const key = `${step.tool} ${JSON.stringify(step.input)}`;
    if (seen.has(key)) repeatedLookups += 1;
    seen.add(key);
  }
  const failed = (step: TracedToolStep) => step.errorCode !== null && !REFUSED.has(step.errorCode);

  return {
    plan,
    metrics: {
      planned: plan !== null,
      replans: Math.max(0, plans.length - 1),
      planAdherence:
        planned.size === 0
          ? null
          : [...planned].filter((name) => ran.has(name)).length / planned.size,
      unplannedLookups:
        plan === null ? 0 : lookups.filter((step) => !planned.has(step.tool)).length,
      finishedAsPlanned:
        plan === null ? null : plan.finish === (finish === 'abstain' ? 'answer' : finish),
      modelSteps: steps.filter((step) => step.kind === 'model').length,
      lookups: lookups.length,
      emptyLookups: lookups.filter((step) => step.errorCode === null && step.found === 0).length,
      repeatedLookups,
      refusedCalls: tools.filter((step) => step.errorCode !== null && REFUSED.has(step.errorCode))
        .length,
      toolErrors: lookups.filter(failed).length,
      lookupMs: lookups.reduce((sum, step) => sum + step.latencyMs, 0),
      citationsDropped,
    },
  };
}
