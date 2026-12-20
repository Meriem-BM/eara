import type {
  AgentPlan,
  RunFinish,
  RunMetrics,
  TracedModelStep,
  TracedStep,
  TracedToolStep,
} from '@eara/core';
import { AnswerInput, answerTool } from '../../tools/run/finish.ts';
import { PlanInput, planTool } from '../../tools/run/plan.ts';
import { OUTPUT_CHECK } from '../checks/outgoing.ts';
import type { RunChecks } from '../state/run-state.ts';
import { PROPOSED_OUTPUT } from '../steps/calls.ts';
import { isLookup, refused } from '../steps/rules.ts';

// How a run went, from its steps alone: what it planned against what it did, and how
// its lookups went. Nothing here reads words, so these are kept for every run.

export function assessRun(
  steps: readonly TracedStep[],
  finish: RunFinish,
  citationsDropped: number,
  /** The tools that change something: their steps that worked are changes made. */
  actions: ReadonlySet<string>,
  checks: RunChecks,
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
  const answers = steps.flatMap((step) =>
    step.kind === 'model'
      ? step.calls.flatMap((call) => {
          if (call.name !== answerTool.name) return [];
          const parsed = AnswerInput.safeParse(call.input);
          return parsed.success ? [parsed.data] : [];
        })
      : [],
  );
  const finalParts = answers.at(-1)?.parts ?? [];
  const moves = (reason: string) =>
    steps.filter((step) => step.kind === 'state' && step.reason === reason).length;
  const tools = steps.filter((step): step is TracedToolStep => step.kind === 'tool');
  const modelSteps = steps.filter((step): step is TracedModelStep => step.kind === 'model');
  const lookups = steps.filter(isLookup);
  const planned = new Set(plan?.steps.map((step) => step.tool) ?? []);
  const ran = new Set(lookups.map((step) => step.tool));
  const seen = new Set<string>();
  let repeatedLookups = 0;
  for (const step of lookups) {
    const key = `${step.tool} ${JSON.stringify(step.input)}`;
    if (seen.has(key)) repeatedLookups += 1;
    seen.add(key);
  }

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
      refusedCalls: tools.filter(refused).length,
      toolErrors: lookups.filter((step) => step.errorCode !== null).length,
      lookupMs: lookups.reduce((sum, step) => sum + step.latencyMs, 0),
      citationsDropped,
      parts: plan?.parts?.length ?? 0,
      partsBlocked: finalParts.filter((part) => part.status === 'blocked').length,
      repairs: moves('repair'),
      stalls: moves('stalled'),
      cachedLookups: lookups.filter((step) => step.cached).length,
      retries: tools.reduce((sum, step) => sum + step.retries, 0),
      escalated: steps.some((step) => step.kind === 'state' && step.reason.startsWith('escalate')),
      clarified: steps.some(
        (step) => step.kind === 'model' && step.calls.some((call) => call.name === 'clarify'),
      ),
      approvalAsked: moves('approval needed') > 0,
      peakContextTokens: Math.max(0, ...modelSteps.map((step) => step.contextTokens)),
      shortenedResults: modelSteps.reduce((sum, step) => sum + step.shortened, 0),
      secretsRemoved: checks.hidden,
      inputsFlagged: checks.flagged,
      outputChanged: steps.some(
        (step) => step.kind === 'state' && step.reason.startsWith(OUTPUT_CHECK),
      ),
      actionsApplied: tools.filter(
        (step) =>
          actions.has(step.tool) && step.errorCode === null && step.output !== PROPOSED_OUTPUT,
      ).length,
    },
  };
}
