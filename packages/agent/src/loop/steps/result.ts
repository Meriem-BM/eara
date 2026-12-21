import type { ToolCall, ToolResult } from '@eara/core';
import { boundItems } from '@eara/runtime';
import type { CitableItem } from '../../tools/citable.ts';
import type { ToolOutcome } from '../../tools/definition.ts';
import type { Ledger } from '../answer/ledger.ts';
import { checkIncoming } from '../checks/incoming.ts';
import { briefText, errorText, toolOutputText } from '../messages.ts';
import { recordToolStep, type Trace } from '../record/trace.ts';
import { classify, messageFor } from '../recover/failure.ts';
import type { RunChecks } from '../state/run-state.ts';

/** What a call's result is filed in: refs, the trace, and what the checks found. */
export interface ResultRun {
  trace: Trace;
  ledger: Ledger;
  /** Calls whose results came from a calendar: never saved in a checkpoint. */
  unkeptCalls: Set<string>;
  checks: RunChecks;
  calendarReads: string[];
  /** Items the instruction check read this run, and whether it flagged them. */
  screened?: ReadonlyMap<string, boolean>;
}

export interface CallTiming {
  startedAt: Date;
  latencyMs: number;
  cached: boolean;
  retries: number;
}

/**
 * A call's outcome as the model reads it: what it found gets refs in the ledger, a
 * failure says what to do for its kind, and the step is traced (nothing from a calendar
 * kept).
 */
export function resultFor(
  run: ResultRun,
  call: ToolCall,
  outcome: ToolOutcome,
  effect: 'read' | 'action',
  timing: CallTiming,
  resultChars: number,
): ToolResult {
  // Secrets out first: the ledger, the quotes it checks and the model see the same text.
  const checked = outcome.ok ? outcome.output.receipts.map((item) => checkedItem(run, item)) : [];
  const receipts = checked.map(({ item }) => item);
  const bounded = outcome.ok ? boundItems(receipts, resultChars) : null;
  // The ledger keeps the full texts of what was shown, so its quotes still check.
  const refs = bounded !== null ? run.ledger.add(receipts.slice(0, bounded.shown.length)) : [];
  const shown = refs.flatMap(({ ref }, index) => {
    const receipt = bounded?.shown[index];
    const flagged = checked[index]?.flagged ?? false;
    return receipt === undefined ? [] : [{ ref, receipt, flagged }];
  });
  const output = outcome.ok
    ? toolOutputText(outcome.output, shown, bounded?.omitted ?? 0)
    : errorText({
        code: outcome.error.code,
        message: messageFor(classify(outcome.error.code, effect), outcome.error.message),
      });

  // Nothing from a calendar is kept, not even which meetings were read.
  const fromCalendar = refs.some(({ receipt }) => receipt.type === 'calendar');
  if (fromCalendar) run.unkeptCalls.add(call.id);
  // A booking's own confirmation is the asker's to repeat; what a calendar showed isn't.
  if (effect === 'read') {
    run.calendarReads.push(
      ...refs.flatMap(({ receipt }) => (receipt.type === 'calendar' ? [receipt.text] : [])),
    );
  }
  recordToolStep(run.trace, call, {
    output: fromCalendar ? null : output,
    found: refs.length,
    // Only memory has ids to keep; a calendar or another tool's item lives in this run.
    receiptIds: refs.flatMap(({ receipt }) =>
      receipt.type === 'calendar' || receipt.type === 'live' ? [] : [receipt.id],
    ),
    errorCode: outcome.ok ? null : outcome.error.code,
    ...timing,
  });

  const result = { callId: call.id, name: call.name, output, isError: !outcome.ok };
  return outcome.ok ? { ...result, brief: briefText(shown, outcome.output.data) } : result;
}

/** One item a tool returned, its secrets out, counted on the run with any flag. */
function checkedItem(run: Pick<ResultRun, 'checks' | 'screened'>, item: CitableItem) {
  const incoming = checkIncoming(item.text);
  const { text, kinds } = incoming;
  const flagged = incoming.flagged || run.screened?.get(text) === true;
  run.checks.hidden += kinds.length;
  if (flagged) run.checks.flagged += 1;
  return { item: { ...item, text }, flagged };
}
