import type { Clock, ToolCall, ToolResult } from '@eara/core';
import type { Tool, ToolContext, ToolOutcome } from '../../tools/definition.ts';
import { planTool } from '../../tools/run/plan.ts';
import type { Ledger } from '../answer/ledger.ts';
import { errorText, toolOutputText } from '../messages.ts';
import { recordToolStep, type Trace } from '../record/trace.ts';
import { type CallVerdict, verdictOn } from './rules.ts';

interface ToolRun {
  ctx: ToolContext;
  trace: Trace;
  ledger: Ledger;
}

type Result = { outcome: ToolOutcome } | { failure: unknown };

async function invoke(ctx: ToolContext, verdict: CallVerdict, input: unknown): Promise<Result> {
  if ('refuse' in verdict) return { outcome: { ok: false, error: verdict.refuse } };
  try {
    return { outcome: await verdict.run.call(ctx, input) };
  } catch (failure) {
    // Let sibling calls finish before closing the failed run.
    return { failure };
  }
}

export async function executeCalls(
  clock: Clock,
  run: ToolRun,
  tools: ReadonlyMap<string, Tool>,
  calls: readonly ToolCall[],
  maxCallsPerStep: number,
): Promise<ToolResult[]> {
  const planned = run.trace.steps.some(
    (step) => step.kind === 'tool' && step.tool === planTool.name && step.errorCode === null,
  );
  const completed = await Promise.all(
    calls.map(async (call, position) => {
      const verdict = verdictOn(tools.get(call.name), call, { position, maxCallsPerStep, planned });
      const startedAt = clock.now();
      const result = await invoke(run.ctx, verdict, call.input);
      const latencyMs = 'refuse' in verdict ? 0 : clock.now().getTime() - startedAt.getTime();
      return { call, result, startedAt, latencyMs };
    }),
  );

  // Siblings see the same ledger. Publish refs and trace entries in request order.
  const results: ToolResult[] = [];
  for (const { call, result, startedAt, latencyMs } of completed) {
    if ('failure' in result) {
      recordToolStep(run.trace, call, {
        output: null,
        found: 0,
        receiptIds: [],
        errorCode: 'unexpected_error',
        startedAt,
        latencyMs,
      });
      continue;
    }
    const { outcome } = result;
    const refs = outcome.ok ? run.ledger.add(outcome.output.receipts) : [];
    const output = outcome.ok ? toolOutputText(outcome.output, refs) : errorText(outcome.error);
    // Nothing from a calendar is kept, not even which meetings were read.
    const fromCalendar = refs.some(({ receipt }) => receipt.type === 'calendar');
    recordToolStep(run.trace, call, {
      output: fromCalendar ? null : output,
      found: refs.length,
      // Only memory has ids to keep; a calendar or another tool's item lives in this run.
      receiptIds: refs.flatMap(({ receipt }) =>
        receipt.type === 'calendar' || receipt.type === 'live' ? [] : [receipt.id],
      ),
      errorCode: outcome.ok ? null : outcome.error.code,
      startedAt,
      latencyMs,
    });
    results.push({ callId: call.id, name: call.name, output, isError: !outcome.ok });
  }
  for (const { result } of completed) {
    if ('failure' in result) throw result.failure;
  }
  return results;
}
