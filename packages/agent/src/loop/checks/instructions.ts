import type { InstructionCheck } from '@eara/core';
import type { ToolOutcome } from '../../tools/definition.ts';
import { checkIncoming } from './incoming.ts';

// The items a read returned that no pattern flagged, read by the instruction check, in
// any language. Once an item a run: its verdict is kept and served again. The patterns
// stand alone when the check isn't set up, is down, or there's no time left for it.

/** Less time than this before the answer's reserve: the check is skipped. */
const INSTRUCTION_CHECK_MS = 3_000;

export interface InstructionScreen {
  check: InstructionCheck | null;
  signal: AbortSignal;
  /** Milliseconds left before the time kept for the answer. */
  timeLeftMs: () => number;
}

/** `verdicts`: an item's text, its secrets out → whether the check flagged it. */
export async function screenOutcome(
  screen: InstructionScreen,
  verdicts: Map<string, boolean>,
  outcome: ToolOutcome,
) {
  if (screen.check === null || !outcome.ok || screen.timeLeftMs() < INSTRUCTION_CHECK_MS) return;
  const unflagged = outcome.output.receipts
    .map((item) => checkIncoming(item.text))
    .filter(({ flagged }) => !flagged)
    .map(({ text }) => text);
  const texts = [...new Set(unflagged)].filter((text) => !verdicts.has(text));
  if (texts.length === 0) return;
  // Any failure of the check (out of time, down, refused, nonsense) leaves the patterns'
  // verdict, by design: the check only ever adds caution, so without it nothing is unsafe.
  const flags = await screen.check.check(texts, screen.signal).catch(() => null);
  texts.forEach((text, index) => {
    if (flags !== null) verdicts.set(text, flags[index] === true);
  });
}
