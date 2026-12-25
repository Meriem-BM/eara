import type { ToolCall } from '@eara/core';
import { asJson } from '@eara/guard';

// Helps the model when its last steps found nothing new.

/** How much of each call's input we repeat in the note. */
const INPUT_CHARS = 80;

/** Tells a stuck model what it already tried, and to try another way or finish. */
export function progressNote(tried: readonly ToolCall[]): string {
  const calls = tried.map(describeCall).join('; ');
  return `<progress_note>These found nothing new: ${calls}. Try another way (another tool, other words, the person or the date rather than the topic), or finish now: answer from what you found, or abstain.</progress_note>`;
}

const describeCall = ({ name, input }: ToolCall): string =>
  `${name} ${asJson(input ?? {}).slice(0, INPUT_CHARS)}`;
