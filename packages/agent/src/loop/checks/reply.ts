import type { CheckedReply } from '../answer/citations.ts';
import { recordTransition } from '../record/trace.ts';
import type { RunState } from '../state/run-state.ts';
import { checkOutgoing, OUTPUT_CHECK } from './outgoing.ts';

/**
 * The reply as it goes out, after the last check; a change is traced. A proposal ends
 * on its yes-or-no question, so no note is added after it.
 */
export function checkReply(
  state: RunState,
  reply: CheckedReply,
  where: { shared: boolean; proposal: boolean; at: Date },
): CheckedReply {
  const { answer, changed } = checkOutgoing(reply.answer, {
    shared: where.shared,
    calendarTexts: state.calendarReads,
    removed: where.proposal ? [] : state.checks.removed,
  });
  if (changed.length === 0) return reply;
  // Told once: later replies in the run don't repeat it.
  if (changed.includes('noted')) state.checks.removed = [];
  const phase = state.machine.phase;
  recordTransition(state.trace, {
    from: phase,
    to: phase,
    reason: `${OUTPUT_CHECK}: ${changed.join(', ')}`,
    at: where.at,
  });
  // Refused outright, it rests on nothing it read.
  return changed.includes('calendar') ? { ...reply, answer, citations: [] } : { ...reply, answer };
}
