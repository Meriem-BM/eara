// What kind of failure a tool's error is, and so what the run does about it. Pure: the
// code that ran the call decides by kind, and tells the model what it can do next.

export type FailureKind = 'refused' | 'repairable' | 'transient' | 'permanent' | 'effect_unknown';

/** The loop's own refusals: the call was never made. */
const REFUSED = new Set([
  'too_many_calls',
  'unknown_tool',
  'not_offered',
  'needs_plan',
  'one_action',
]);
/** The model's input was wrong, and it can fix it. */
const REPAIRABLE = new Set(['invalid_input', 'not_found']);

export function classify(code: string, effect: 'read' | 'action'): FailureKind {
  if (REFUSED.has(code)) return 'refused';
  if (REPAIRABLE.has(code)) return 'repairable';
  // A read that didn't get through changed nothing; an action may have.
  if (code === 'unavailable') return effect === 'read' ? 'transient' : 'effect_unknown';
  return 'permanent';
}

/** What the model reads for a failure of this kind (a transient one has run out of retries). */
export function messageFor(kind: FailureKind, message: string): string {
  switch (kind) {
    case 'refused':
    case 'repairable':
      return message;
    case 'permanent':
      return `${message} This won't work in this run: answer from what you have, and mark the part it was for as blocked, with why.`;
    case 'transient':
      return "This isn't answering right now. Don't call it again in this run: use what you have or another tool, and mark the part it was for as blocked.";
    case 'effect_unknown':
      return "It may or may not have happened. Don't try it again: say it may not have gone through.";
  }
}
