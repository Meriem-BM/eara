import type { Clock, ToolCall, ToolResult } from '@eara/core';
import type { Tool, ToolContext, ToolOutcome } from '../../tools/definition.ts';
import { planTool } from '../../tools/run/plan.ts';
import type { Ledger } from '../answer/ledger.ts';
import { errorText, toolOutputText } from '../messages.ts';
import { recordToolStep, type Trace } from '../record/trace.ts';
import type { Spent } from '../state/budget.ts';
import type { CallCache } from './cache.ts';
import { type CallVerdict, verdictOn } from './rules.ts';

interface ToolRun {
  ctx: ToolContext;
  trace: Trace;
  ledger: Ledger;
  spent: Spent;
  /** Calls whose results came from a calendar: never saved in a checkpoint. */
  unkeptCalls: Set<string>;
  cache: CallCache;
}

type Result = { outcome: ToolOutcome } | { failure: unknown };

const OUT_OF_TIME: ToolOutcome = {
  ok: false,
  error: { code: 'out_of_time', message: 'This took too long; finish with what you have.' },
};

/** Settles when the run runs out of time; a read still going then is left behind. */
function outOfTime(signal: AbortSignal): Promise<Result> {
  if (signal.aborted) return Promise.resolve({ outcome: OUT_OF_TIME });
  return new Promise((resolve) =>
    signal.addEventListener('abort', () => resolve({ outcome: OUT_OF_TIME }), { once: true }),
  );
}

async function invoke(ctx: ToolContext, verdict: CallVerdict, input: unknown): Promise<Result> {
  if ('refuse' in verdict) return { outcome: { ok: false, error: verdict.refuse } };
  const running = verdict.run.call(ctx, input).then(
    (outcome): Result => ({ outcome }),
    // Let sibling calls finish before closing the failed run.
    (failure: unknown): Result => ({ failure }),
  );
  return Promise.race([running, outOfTime(ctx.signal)]);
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
      const cacheable =
        'run' in verdict && verdict.run.effect === 'read' && call.name !== planTool.name;
      const hit = cacheable ? run.cache.get(call) : undefined;
      if (hit !== undefined) {
        return { call, result: { outcome: hit }, startedAt, latencyMs: 0, cached: true };
      }
      if (!('refuse' in verdict)) run.spent.toolCalls += 1;
      const result = await invoke(run.ctx, verdict, call.input);
      if (cacheable && 'outcome' in result && result.outcome.ok)
        run.cache.set(call, result.outcome);
      const latencyMs = 'refuse' in verdict ? 0 : clock.now().getTime() - startedAt.getTime();
      return { call, result, startedAt, latencyMs, cached: false };
    }),
  );
  // What a change touched may read differently now.
  const changed = calls.some((call) => tools.get(call.name)?.effect === 'action');
  if (changed) run.cache.clear();

  // Siblings see the same ledger. Publish refs and trace entries in request order.
  const results: ToolResult[] = [];
  for (const { call, result, startedAt, latencyMs, cached } of completed) {
    if ('failure' in result) {
      recordToolStep(run.trace, call, {
        output: null,
        found: 0,
        receiptIds: [],
        errorCode: 'unexpected_error',
        startedAt,
        latencyMs,
        cached,
      });
      continue;
    }
    const { outcome } = result;
    const refs = outcome.ok ? run.ledger.add(outcome.output.receipts) : [];
    const output = outcome.ok ? toolOutputText(outcome.output, refs) : errorText(outcome.error);
    // Nothing from a calendar is kept, not even which meetings were read.
    const fromCalendar = refs.some(({ receipt }) => receipt.type === 'calendar');
    if (fromCalendar) run.unkeptCalls.add(call.id);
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
      cached,
    });
    results.push({ callId: call.id, name: call.name, output, isError: !outcome.ok });
  }
  for (const { result } of completed) {
    if ('failure' in result) throw result.failure;
  }
  return results;
}
