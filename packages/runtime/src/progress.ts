import type { ToolResult } from './types/model.ts';

// Tells whether a run is getting anywhere.

/** After a few steps without progress a run is stalled, and one more makes it stuck. */
export type Progress = 'moving' | 'stalled' | 'stuck';

export function progressOf(stepsWithoutProgress: number, stallSteps: number): Progress {
  if (stepsWithoutProgress < stallSteps) return 'moving';
  return stepsWithoutProgress === stallSteps ? 'stalled' : 'stuck';
}

/** True when a step found something new or changed something. */
export function madeProgress(
  before: { refs: number },
  after: { refs: number },
  results: readonly ToolResult[],
  actions: ReadonlySet<string>,
): boolean {
  const changed = results.some(({ name, isError }) => actions.has(name) && !isError);
  return changed || after.refs > before.refs;
}
