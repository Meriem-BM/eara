import type { AgentPlan, RunFinish, RunMetrics, TracedStep, TracedToolStep } from '@eara/core';
import { stopReasonIn } from '@eara/runtime';
import type { z } from 'zod';
import { AnswerInput, answerTool, clarifyTool } from '../../tools/run/finish.ts';
import { PlanInput, planTool } from '../../tools/run/plan.ts';
import { OUTPUT_CHECK } from '../guardrails/output.ts';
import { isLookup, refused } from '../steps/tool-policy.ts';
import type { RunChecks } from '../types/guardrails.ts';
import { PROPOSED_OUTPUT } from './trace.ts';

// Measures how a run went, from its steps. The metrics hold no text, so we keep them for every
// run. The plan does hold text.

export function assessRun(
  steps: readonly TracedStep[],
  finish: RunFinish,
  citationsDropped: number,
  /** The tools that change something. */
  actions: ReadonlySet<string>,
  checks: RunChecks,
): { plan: AgentPlan | null; metrics: RunMetrics } {
  const modelSteps = steps.filter((step) => step.kind === 'model');
  const toolSteps = steps.filter((step) => step.kind === 'tool');
  const reasons = steps.filter((step) => step.kind === 'state').map(({ reason }) => reason);
  const lookups = steps.filter(isLookup);

  const plans = inputsOf(steps, planTool.name, PlanInput);
  const plan = plans[0] ?? null;
  const planned = new Set(plan?.steps.map(({ tool }) => tool));
  const finalParts = inputsOf(steps, answerTool.name, AnswerInput).at(-1)?.parts ?? [];

  const metrics: RunMetrics = {
    // The plan, and whether the run followed it.
    planned: plan !== null,
    replans: Math.max(0, plans.length - 1),
    planAdherence: shareDone(planned, lookups),
    unplannedLookups: plan === null ? 0 : count(lookups, ({ tool }) => !planned.has(tool)),
    finishedAsPlanned:
      plan === null ? null : plan.finish === (finish === 'abstain' ? 'answer' : finish),
    parts: plan?.parts?.length ?? 0,
    partsBlocked: count(finalParts, ({ status }) => status === 'blocked'),

    // What it looked up and changed.
    lookups: lookups.length,
    emptyLookups: count(lookups, ({ errorCode, found }) => errorCode === null && found === 0),
    repeatedLookups: lookups.length - new Set(lookups.map(sameCall)).size,
    cachedLookups: count(lookups, ({ cached }) => cached),
    lookupMs: sum(lookups, ({ latencyMs }) => latencyMs),
    toolErrors: count(lookups, ({ errorCode }) => errorCode !== null),
    refusedCalls: count(toolSteps, refused),
    retries: sum(toolSteps, ({ retries }) => retries),
    actionsApplied: count(toolSteps, (step) => actions.has(step.tool) && wasMade(step)),

    // How it moved, and what cut it short.
    repairs: count(reasons, (reason) => reason === 'repair'),
    stalls: count(reasons, (reason) => reason === 'stalled'),
    escalated: reasons.some((reason) => reason.startsWith('escalate')),
    approvalAsked: reasons.includes('approval needed'),
    clarified: modelSteps.some(({ calls }) => calls.some(({ name }) => name === clarifyTool.name)),
    stoppedBy: reasons.map(stopReasonIn).find((reason) => reason !== null) ?? null,

    // The size of what the model read.
    modelSteps: modelSteps.length,
    peakContextTokens: Math.max(0, ...modelSteps.map(({ contextTokens }) => contextTokens)),
    shortenedResults: sum(modelSteps, ({ shortened }) => shortened),

    // What the guardrails found.
    citationsDropped,
    secretsRemoved: checks.hidden,
    inputsFlagged: checks.flagged,
    inputsUnchecked: checks.unchecked,
    outputChanged: reasons.some((reason) => reason.startsWith(OUTPUT_CHECK)),
  };
  return { plan, metrics };
}

/** What the model gave this tool each time, without the calls that were not valid. */
function inputsOf<T>(steps: readonly TracedStep[], tool: string, schema: z.ZodType<T>): T[] {
  return steps
    .flatMap((step) => (step.kind === 'model' ? step.calls : []))
    .filter(({ name }) => name === tool)
    .flatMap(({ input }) => {
      const parsed = schema.safeParse(input);
      return parsed.success ? [parsed.data] : [];
    });
}

/** The share of planned tools that ran, or null when none were planned. */
function shareDone(
  planned: ReadonlySet<string>,
  lookups: readonly TracedToolStep[],
): number | null {
  if (planned.size === 0) return null;
  const ran = new Set(lookups.map(({ tool }) => tool));
  return count([...planned], (tool) => ran.has(tool)) / planned.size;
}

/** Two calls with the same key asked for the same thing. */
const sameCall = ({ tool, input }: TracedToolStep) => `${tool} ${JSON.stringify(input)}`;

/** A proposed change has not been made yet. */
const wasMade = ({ errorCode, output }: TracedToolStep) =>
  errorCode === null && output !== PROPOSED_OUTPUT;

const count = <T>(items: readonly T[], matches: (item: T) => boolean): number =>
  items.filter(matches).length;

const sum = <T>(items: readonly T[], of: (item: T) => number): number =>
  items.reduce((total, item) => total + of(item), 0);
