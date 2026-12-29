import type { TracedStep, TracedToolStep } from '@eara/core';
import { PlanInput, planTool } from '../../tools/run/plan.ts';
import type { Wording } from '../../wording/wording.ts';
import { PROPOSED_OUTPUT } from '../tracing/trace.ts';

// Says what really happened to a change. The model may claim "booked" in any language, so we
// look at the steps it ran and not at its words.

/** With these errors, we can't tell whether the change went through. */
const UNSETTLED = new Set(['unavailable', 'out_of_time', 'already_done']);

/**
 * Returns the line to add to the reply, or null when none is needed. `silent` means the reply
 * doesn't mention the run's work, so we also say when a change was made.
 */
export function changeNote(
  steps: readonly TracedStep[],
  actions: ReadonlySet<string>,
  { silent, notes }: { silent: boolean; notes: Wording['changes'] },
): string | null {
  const calls = steps.filter((step) => step.kind === 'tool');
  const changes = calls.filter((call) => actions.has(call.tool));
  if (changes.length === 0) {
    return calls.some((call) => plans(call, actions)) ? notes.notDone : null;
  }

  // A proposed change has no result until the asker answers.
  const finished = changes.filter((call) => call.output !== PROPOSED_OUTPUT);
  if (finished.some(isUnsettled)) return notes.unknown;

  // The last one decides, because the model may have fixed an earlier failure.
  const last = finished.at(-1);
  if (last === undefined) return null;
  if (worked(last)) return silent ? notes.done : null;
  return finished.some(worked) ? notes.notAll : notes.notDone;
}

/** With a new proposal: the change before it was made. They may say no and never hear of it. */
export function earlierChangeNote(
  steps: readonly TracedStep[],
  actions: ReadonlySet<string>,
  notes: Wording['changes'],
): string | null {
  const last = steps
    .filter((step) => step.kind === 'tool')
    .findLast((call) => actions.has(call.tool) && call.output !== PROPOSED_OUTPUT);
  return last !== undefined && worked(last) ? notes.earlierDone : null;
}

/** Whether the plan includes one of these tools. */
export function plans(call: TracedToolStep, tools: ReadonlySet<string>): boolean {
  if (call.tool !== planTool.name) return false;
  const plan = PlanInput.safeParse(call.input);
  return plan.success && plan.data.steps.some(({ tool }) => tools.has(tool));
}

const worked = ({ errorCode }: TracedToolStep) => errorCode === null;

const isUnsettled = ({ errorCode }: TracedToolStep) =>
  errorCode !== null && UNSETTLED.has(errorCode);
