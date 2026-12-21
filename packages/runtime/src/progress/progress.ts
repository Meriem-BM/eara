import type { ToolResult } from '../model/chat-model.ts';

// Whether the run is getting anywhere. A step makes progress when it finds something new
// or changes something; after a few steps without, the model is told so, and after one
// more it may only finish.

export type Progress = 'moving' | 'stalled' | 'stuck';

export function madeProgress(
  before: { refs: number },
  after: { refs: number },
  results: readonly ToolResult[],
  actions: ReadonlySet<string>,
): boolean {
  return (
    after.refs > before.refs ||
    results.some((result) => actions.has(result.name) && !result.isError)
  );
}

export function progressOf(stepsWithoutProgress: number, stallSteps: number): Progress {
  if (stepsWithoutProgress < stallSteps) return 'moving';
  return stepsWithoutProgress === stallSteps ? 'stalled' : 'stuck';
}
