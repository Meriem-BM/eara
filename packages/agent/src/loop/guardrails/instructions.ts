import type { InjectionCheck } from '@eara/core';
import type { ToolOutcome } from '../../tools/definition.ts';
import { checkInput } from './input.ts';

// Asks a small model to find hidden orders the patterns missed, in any language.

/** Skip the check when less time than this is left. */
const MIN_TIME_MS = 3_000;

export interface InstructionScreen {
  /** Null when the check isn't set up. Then only the patterns are used. */
  check: InjectionCheck | null;
  signal: AbortSignal;
  /** Time left before we must start writing the answer. */
  timeLeftMs: () => number;
}

/**
 * Returns how many items we couldn't check. While there are any, every change needs a yes.
 * `verdicts` remembers each text, so none is checked twice.
 */
export async function screenOutcome(
  { check, signal, timeLeftMs }: InstructionScreen,
  verdicts: Map<string, boolean>,
  outcome: ToolOutcome,
): Promise<number> {
  if (check === null) return 0;

  const texts = textsToCheck(outcome, verdicts);
  if (texts.length === 0) return 0;
  if (timeLeftMs() < MIN_TIME_MS) return texts.length;

  // A failed check counts as "not checked", so the run can still go on.
  const flags = await check.check(texts, { signal }).catch(() => null);
  if (flags === null) return texts.length;

  for (const [index, text] of texts.entries()) verdicts.set(text, flags[index] === true);
  return 0;
}

/** New texts that the patterns didn't flag. */
function textsToCheck(outcome: ToolOutcome, verdicts: ReadonlyMap<string, boolean>): string[] {
  if (!outcome.ok) return [];
  const { receipts, alsoRead = [] } = outcome.output;
  const unflagged = [...receipts.map(({ text }) => text), ...alsoRead]
    .map(checkInput)
    .filter(({ text, flagged }) => !flagged && !verdicts.has(text));
  return [...new Set(unflagged.map(({ text }) => text))];
}
