import type { Wording } from '../../wording/wording.ts';
import type { CheckedReply } from '../answer/citations.ts';
import type { Finish } from '../machine.ts';
import type { RunState } from '../state/types.ts';
import { recordTransition } from '../tracing/trace.ts';
import { redactReply } from './redact.ts';
import { changeNote } from './verify.ts';

// The last check on a reply, right before it is sent.

/** The name this check has in the trace. */
export const OUTPUT_CHECK = 'output check';

export interface ReplyContext {
  /** Other people will read the reply. */
  shared: boolean;
  finish: Finish['kind'] | null;
  /** The tools that change something. */
  actions: ReadonlySet<string>;
  wording: Wording;
  at: Date;
}

export function checkReply(
  state: RunState,
  reply: CheckedReply,
  { shared, finish, actions, wording, at }: ReplyContext,
): CheckedReply {
  // While the run is still asking something, the note about changes waits for the final reply.
  const asking = finish === 'approve' || finish === 'clarify';
  const silent = reply.abstained || finish === 'escalate';

  const { answer, edits } = redactReply(reply.answer, {
    shared,
    calendarTexts: state.calendarReads,
    change: asking
      ? null
      : changeNote(state.trace.steps, actions, { silent, notes: wording.changes }),
    removed: finish === 'approve' ? [] : state.checks.removed,
    wording,
  });
  if (edits.length === 0) return reply;

  // The asker was told, so later replies don't repeat it.
  if (edits.includes('noted')) state.checks.removed = [];

  const { phase } = state.machine;
  const reason = `${OUTPUT_CHECK}: ${edits.join(', ')}`;
  recordTransition(state.trace, { from: phase, to: phase, reason, at });

  // The whole answer was refused, so it has no sources.
  const citations = edits.includes('calendar') ? [] : reply.citations;
  return { ...reply, answer, citations };
}
