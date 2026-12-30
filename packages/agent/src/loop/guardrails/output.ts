import type { Wording } from '../../wording/wording.ts';
import type { Finish } from '../machine.ts';
import { recordTransition } from '../tracing/trace.ts';
import type { CheckedReply } from '../types/answer.ts';
import type { RunState } from '../types/state.ts';
import { redactReply } from './redact.ts';
import { changeNote, earlierChangeNote } from './verify.ts';

// The last check on a reply, right before it is sent.

/** The name this check has in the trace. */
export const OUTPUT_CHECK = 'output check';

interface ReplyContext {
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
  const { answer, edits } = redactReply(reply.answer, {
    shared,
    calendarTexts: state.calendarReads,
    change: noteFor(state, reply, { finish, actions, wording }),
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

/** What the reply has to add about changes. While the run is still asking, most of it waits. */
function noteFor(
  { trace }: RunState,
  { abstained, answer }: CheckedReply,
  { finish, actions, wording }: Pick<ReplyContext, 'finish' | 'actions' | 'wording'>,
): string | null {
  const notes = wording.changes;
  if (finish === 'clarify') return null;
  // The reply already says it.
  if (answer === wording.approval.unsure) return null;
  if (finish === 'approve') return earlierChangeNote(trace.steps, actions, notes);
  return changeNote(trace.steps, actions, { silent: abstained || finish === 'escalate', notes });
}
