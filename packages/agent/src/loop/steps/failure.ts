import type { TracedStep } from '@eara/core';

// Sorts tool errors by type, so the loop knows whether to retry and what to tell the model.

export type FailureKind = 'refused' | 'repairable' | 'transient' | 'permanent' | 'effect_unknown';

/** The loop refused these calls, so they never ran. */
export const REFUSED: ReadonlySet<string> = new Set([
  'too_many_calls',
  'unknown_tool',
  'not_offered',
  'needs_plan',
  'one_action',
  'may_be_done',
]);

/** The model made a mistake that it can fix. */
const REPAIRABLE = new Set(['invalid_input', 'not_found']);

export function classify(code: string, effect: 'read' | 'action'): FailureKind {
  if (REFUSED.has(code)) return 'refused';
  if (REPAIRABLE.has(code)) return 'repairable';
  // A failed read changed nothing, so we can retry it. A failed action may have gone through.
  if (code === 'unavailable') return effect === 'read' ? 'transient' : 'effect_unknown';
  return 'permanent';
}

/**
 * What never got its answer, even when it was tried again. A change comes first, because it may
 * have been made.
 */
export function unansweredIn(
  steps: readonly TracedStep[],
  actions: ReadonlySet<string>,
): 'change' | 'lookup' | null {
  const last = new Map(
    steps.flatMap((step) => (step.kind === 'tool' ? [[step.tool, step.errorCode] as const] : [])),
  );
  const unanswered = [...last]
    .filter(([, code]) => code === 'unavailable' || code === 'out_of_time')
    .map(([tool]) => tool);
  if (unanswered.length === 0) return null;
  return unanswered.some((tool) => actions.has(tool)) ? 'change' : 'lookup';
}

/** What the model is told about each type of failure. */
export function messageFor(kind: FailureKind, message: string): string {
  switch (kind) {
    case 'refused':
    case 'repairable':
      return message;
    case 'permanent':
      return `${message} This won't work in this run: answer from what you have, and mark the part it was for as blocked, with why. If there is nothing else to say, don't abstain: finish with \`reply\`, and tell them kindly why it can't be done, or ask for what is missing.`;
    case 'transient':
      return "This isn't answering right now. Don't call it again in this run: use what you have or another tool, and mark the part it was for as blocked.";
    case 'effect_unknown':
      return "It may or may not have happened. Don't try it again: say it may not have gone through.";
  }
}
