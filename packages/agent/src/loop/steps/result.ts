import type { ToolCall, ToolResult } from '@eara/core';
import { boundItems } from '@eara/runtime';
import { type CitableItem, isFromMemory } from '../../tools/citable.ts';
import type { ToolOutcome } from '../../tools/definition.ts';
import type { Evidence } from '../answer/evidence.ts';
import { checkInput } from '../guardrails/input.ts';
import type { RunChecks } from '../state/types.ts';
import { recordToolStep, type Trace } from '../tracing/trace.ts';
import { classify, messageFor } from './failure.ts';
import { briefText, errorText, toolOutputText } from './messages.ts';

// Turns what a tool returned into what the model reads.

/** The parts of the run that a call's result updates. */
export interface ResultRun {
  trace: Trace;
  evidence: Evidence;
  /** Calls that read a calendar. Their results are never saved. */
  unkeptCalls: Set<string>;
  checks: RunChecks;
  calendarReads: string[];
  /** What the instruction check said about each item. */
  screened?: ReadonlyMap<string, boolean>;
}

export interface CallTiming {
  startedAt: Date;
  latencyMs: number;
  cached: boolean;
  retries: number;
}

/**
 * Prepares a call's result for the model. Found items get a ref, and errors say what to do
 * next. The step is also recorded, without any calendar content.
 */
export function resultFor(
  run: ResultRun,
  call: ToolCall,
  outcome: ToolOutcome,
  effect: 'read' | 'action',
  timing: CallTiming,
  resultChars: number,
): ToolResult {
  if (!outcome.ok) {
    const { code, message } = outcome.error;
    const output = errorText({ code, message: messageFor(classify(code, effect), message) });
    recordToolStep(run.trace, call, {
      output,
      found: 0,
      receiptIds: [],
      errorCode: code,
      ...timing,
    });
    return { callId: call.id, name: call.name, output, isError: true };
  }

  const { shown, full, omitted } = addToEvidence(run, outcome.output.receipts, resultChars);
  const output = toolOutputText(outcome.output, shown, omitted);

  // Keep nothing from a calendar, not even which meetings were read.
  const meetings = full.filter(({ type }) => type === 'calendar');
  const fromCalendar = meetings.length > 0;
  if (fromCalendar) run.unkeptCalls.add(call.id);
  // The asker may share their own booking, but a group reply must not repeat other meetings.
  if (effect === 'read') run.calendarReads.push(...meetings.map(({ text }) => text));

  recordToolStep(run.trace, call, {
    output: fromCalendar ? null : output,
    found: full.length,
    receiptIds: full.filter(isFromMemory).map(({ id }) => id),
    errorCode: null,
    ...timing,
  });

  const brief = briefText(shown, outcome.output.data);
  return { callId: call.id, name: call.name, output, isError: false, brief };
}

/**
 * Gives a ref to each item that fits. The model may see a shortened text, but the evidence keeps
 * it in full, so quotes can still be checked.
 */
function addToEvidence(run: ResultRun, items: readonly CitableItem[], resultChars: number) {
  // Remove secrets first, so the evidence and the model see the same text.
  const checked = items.map((item) => checkedItem(run, item));
  const bounded = boundItems(
    checked.map(({ item }) => item),
    resultChars,
  );
  const fitting = checked.slice(0, bounded.shown.length);
  const refs = run.evidence.add(fitting.map(({ item }) => item));

  const shown = bounded.shown.flatMap((receipt, index) => {
    const ref = refs[index]?.ref;
    const flagged = checked[index]?.flagged ?? false;
    return ref === undefined ? [] : [{ ref, receipt, flagged }];
  });
  return { shown, full: fitting.map(({ item }) => item), omitted: bounded.omitted };
}

/** Removes secrets from one item and counts what was found. */
function checkedItem(run: ResultRun, item: CitableItem): { item: CitableItem; flagged: boolean } {
  const { text, kinds, flagged: looksFlagged } = checkInput(item.text);
  const flagged = looksFlagged || run.screened?.get(text) === true;
  run.checks.hidden += kinds.length;
  if (flagged) run.checks.flagged += 1;
  return { item: { ...item, text }, flagged };
}
