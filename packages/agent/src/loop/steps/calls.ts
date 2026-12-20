import type { Clock, ToolCall, ToolResult } from '@eara/core';
import type { CitableItem } from '../../tools/citable.ts';
import type { Tool, ToolContext, ToolOutcome } from '../../tools/definition.ts';
import { planTool } from '../../tools/run/plan.ts';
import { type ActionDeps, gateAction, type Proposal } from '../actions/gate.ts';
import type { Ledger } from '../answer/ledger.ts';
import { checkIncoming } from '../checks/incoming.ts';
import { boundItems } from '../context/bound.ts';
import { briefText, errorText, toolOutputText } from '../messages.ts';
import { recordToolStep, type Trace } from '../record/trace.ts';
import { backoffMs, pause } from '../recover/backoff.ts';
import { classify, messageFor } from '../recover/failure.ts';
import type { Spent } from '../state/budget.ts';
import type { RunChecks } from '../state/run-state.ts';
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
  retry: RetryPolicy;
  actions: ActionDeps;
  /** The most of one result the model is shown. */
  resultChars: number;
  checks: RunChecks;
  calendarReads: string[];
}

/** How reads are tried again after a passing outage. */
export interface RetryPolicy {
  baseMs: number;
  random: () => number;
  /** Retries across the run. */
  max: number;
  /** No wait may run past this: the rest is kept for the answer. */
  until: Date;
}

/** A read tried again per call, at most. */
const RETRIES_PER_CALL = 2;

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
  const tool = verdict.run;
  const called =
    tool.effect === 'read'
      ? tool.call(ctx, input)
      : Promise.reject(new Error('An action runs through the gate'));
  const running = called.then(
    (outcome): Result => ({ outcome }),
    // Let sibling calls finish before closing the failed run.
    (failure: unknown): Result => ({ failure }),
  );
  return Promise.race([running, outOfTime(ctx.signal)]);
}

/** The trace of a call put to the asker: the model reads nothing back for it yet. */
export const PROPOSED_OUTPUT = 'proposed';

/**
 * The step's calls, run side by side: their results in order, and the action that now
 * waits for the asker's yes, if one does (it has no result yet: their answer gives it).
 */
export async function executeCalls(
  clock: Clock,
  run: ToolRun,
  tools: ReadonlyMap<string, Tool>,
  calls: readonly ToolCall[],
  maxCallsPerStep: number,
): Promise<{ results: ToolResult[]; proposal: Proposal | null }> {
  const planned = run.trace.steps.some(
    (step) => step.kind === 'tool' && step.tool === planTool.name && step.errorCode === null,
  );
  const verdicts = calls.map((call, position) =>
    verdictOn(tools.get(call.name), call, { position, maxCallsPerStep, planned }),
  );
  const firstAction = verdicts.findIndex(
    (verdict) => 'run' in verdict && verdict.run.effect === 'action',
  );
  let proposal: Proposal | null = null;
  const completed = await Promise.all(
    calls.map(async (call, position) => {
      const verdict =
        verdicts[position] ?? verdictOn(undefined, call, { position, maxCallsPerStep, planned });
      const startedAt = clock.now();
      if ('run' in verdict && verdict.run.effect === 'action') {
        run.spent.toolCalls += 1;
        const action = verdict.run;
        const gated = await gateAction(
          run.actions,
          run.ctx,
          action,
          call,
          position === firstAction,
          run.checks.flagged > 0,
        ).then(
          (gated) => gated,
          (failure: unknown) => ({ failure }),
        );
        const latencyMs = clock.now().getTime() - startedAt.getTime();
        if ('proposal' in gated) proposal = gated.proposal;
        const result: Result | null =
          'proposal' in gated ? null : 'failure' in gated ? gated : { outcome: gated.outcome };
        return { call, result, startedAt, latencyMs, cached: false, retries: 0 };
      }
      const cacheable =
        'run' in verdict && verdict.run.effect === 'read' && call.name !== planTool.name;
      const hit = cacheable ? run.cache.get(call) : undefined;
      if (hit !== undefined) {
        const result: Result = { outcome: hit };
        return { call, result, startedAt, latencyMs: 0, cached: true, retries: 0 };
      }
      if (!('refuse' in verdict)) run.spent.toolCalls += 1;
      let result = await invoke(run.ctx, verdict, call.input);
      let retries = 0;
      while (cacheable && passing(result) && (await mayRetry(clock, run, retries))) {
        retries += 1;
        run.spent.retries += 1;
        result = await invoke(run.ctx, verdict, call.input);
      }
      // A read still out after its retries stays out for the run: it isn't asked again.
      if (cacheable && 'outcome' in result && (result.outcome.ok || passing(result))) {
        run.cache.set(call, result.outcome);
      }
      const latencyMs = 'refuse' in verdict ? 0 : clock.now().getTime() - startedAt.getTime();
      return { call, result, startedAt, latencyMs, cached: false, retries };
    }),
  );
  // What a change touched may read differently now.
  const changed = calls.some((call) => tools.get(call.name)?.effect === 'action');
  if (changed) run.cache.clear();

  // Siblings see the same ledger. Publish refs and trace entries in request order.
  const results: ToolResult[] = [];
  for (const { call, result, startedAt, latencyMs, cached, retries } of completed) {
    if (result === null) {
      // Proposed: it waits for the asker, and gets its result from their answer.
      recordToolStep(run.trace, call, {
        output: PROPOSED_OUTPUT,
        found: 0,
        receiptIds: [],
        errorCode: null,
        startedAt,
        latencyMs,
        cached,
        retries,
      });
      continue;
    }
    if ('failure' in result) {
      recordToolStep(run.trace, call, {
        output: null,
        found: 0,
        receiptIds: [],
        errorCode: 'unexpected_error',
        startedAt,
        latencyMs,
        cached,
        retries,
      });
      continue;
    }
    const { outcome } = result;
    const effect = tools.get(call.name)?.effect === 'action' ? 'action' : 'read';
    results.push(
      resultFor(
        run,
        call,
        outcome,
        effect,
        { startedAt, latencyMs, cached, retries },
        run.resultChars,
      ),
    );
  }
  for (const { result } of completed) {
    if (result !== null && 'failure' in result) throw result.failure;
  }
  return { results, proposal };
}

/** A read that failed as a passing outage: worth trying again. */
const passing = (result: Result): boolean =>
  'outcome' in result &&
  !result.outcome.ok &&
  classify(result.outcome.error.code, 'read') === 'transient';

/**
 * Waits before the next try, when one is allowed: retries left for the call and the run,
 * and time to wait before the answer's share of the time. False when there is none.
 */
async function mayRetry(clock: Clock, run: ToolRun, retries: number): Promise<boolean> {
  const { retry, ctx } = run;
  if (retries >= RETRIES_PER_CALL || run.spent.retries >= retry.max) return false;
  const wait = backoffMs(retries, retry.baseMs, retry.random);
  if (clock.now().getTime() + wait > retry.until.getTime()) return false;
  await pause(wait, ctx.signal);
  return !ctx.signal.aborted;
}

/**
 * A call's outcome as the model reads it: what it found gets refs in the ledger, a
 * failure says what to do for its kind, and the step is traced (nothing from a calendar
 * kept).
 */
export function resultFor(
  run: Pick<ToolRun, 'trace' | 'ledger' | 'unkeptCalls' | 'checks' | 'calendarReads'>,
  call: ToolCall,
  outcome: ToolOutcome,
  effect: 'read' | 'action',
  timing: { startedAt: Date; latencyMs: number; cached: boolean; retries: number },
  resultChars: number,
): ToolResult {
  // Secrets out first: the ledger, the quotes it checks and the model see the same text.
  const checked = outcome.ok ? outcome.output.receipts.map((item) => checkedItem(run, item)) : [];
  const receipts = checked.map(({ item }) => item);
  const bounded = outcome.ok ? boundItems(receipts, resultChars) : null;
  // The ledger keeps the full texts of what was shown, so its quotes still check.
  const refs = bounded !== null ? run.ledger.add(receipts.slice(0, bounded.shown.length)) : [];
  const shownRefs = refs.flatMap(({ ref }, index) => {
    const receipt = bounded?.shown[index];
    const flagged = checked[index]?.flagged ?? false;
    return receipt === undefined ? [] : [{ ref, receipt, flagged }];
  });
  const output = outcome.ok
    ? toolOutputText(outcome.output, shownRefs, bounded?.omitted ?? 0)
    : errorText({
        code: outcome.error.code,
        message: messageFor(classify(outcome.error.code, effect), outcome.error.message),
      });
  // Nothing from a calendar is kept, not even which meetings were read.
  const fromCalendar = refs.some(({ receipt }) => receipt.type === 'calendar');
  if (fromCalendar) run.unkeptCalls.add(call.id);
  // A booking's own confirmation is the asker's to repeat; what a calendar showed isn't.
  if (effect === 'read') {
    for (const { receipt } of refs)
      if (receipt.type === 'calendar') run.calendarReads.push(receipt.text);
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
  return outcome.ok ? { ...result, brief: briefText(shownRefs, outcome.output.data) } : result;
}

/** One item a tool returned, its secrets out, counted on the run with any flag. */
function checkedItem(run: Pick<ToolRun, 'checks'>, item: CitableItem) {
  const { text, kinds, flagged } = checkIncoming(item.text);
  run.checks.hidden += kinds.length;
  if (flagged) run.checks.flagged += 1;
  return { item: { ...item, text }, flagged };
}
