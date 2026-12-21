import type { ToolCall } from '@eara/core';
import { asJson } from '@eara/guard';

const INPUT_CHARS = 80;

/** What the model is told once it stalled: what it tried, and to do otherwise or finish. */
export function progressNote(tried: readonly ToolCall[]): string {
  const calls = tried
    .map((call) => `${call.name} ${asJson(call.input ?? {}).slice(0, INPUT_CHARS)}`)
    .join('; ');
  return `<progress_note>These found nothing new: ${calls}. Try another way (another tool, other words, the person or the date rather than the topic), or finish now: answer from what you found, or abstain.</progress_note>`;
}
