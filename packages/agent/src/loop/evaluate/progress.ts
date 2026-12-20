import type { ToolCall, ToolResult } from '@eara/core';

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

const INPUT_CHARS = 80;

/** What the model is told once it stalled: what it tried, and to do otherwise or finish. */
export function progressNote(tried: readonly ToolCall[]): string {
  const calls = tried
    .map((call) => `${call.name} ${JSON.stringify(call.input ?? {}).slice(0, INPUT_CHARS)}`)
    .join('; ');
  return `<progress_note>These found nothing new: ${calls}. Try another way (another tool, other words, the person or the date rather than the topic), or finish now: answer from what you found, or abstain.</progress_note>`;
}
