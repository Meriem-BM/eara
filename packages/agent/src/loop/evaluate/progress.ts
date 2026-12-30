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

/**
 * On the last step only the finishing tools are left. Without this the model takes the others for
 * missing, and says it can't do something that it can.
 */
export const LAST_STEP_NOTE =
  "<progress_note>This is your last step, so only the tools that finish are left. You can still do what the others do, just not in this reply. Finish now with what you found. If something they asked for isn't done, say that you ran out of time for it and that they can ask again. Never say that you can't do it, or that you don't have the tool.</progress_note>";

const describeCall = ({ name, input }: ToolCall): string =>
  `${name} ${asJson(input ?? {}).slice(0, INPUT_CHARS)}`;
