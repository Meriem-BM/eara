import type { Clock, ToolCall } from '@eara/core';
import { backoffMs, type CallCache, pause, type Spent } from '@eara/runtime';
import type { ReadTool, ToolContext, ToolOutcome } from '../../tools/definition.ts';
import { planTool } from '../../tools/run/plan.ts';
import { type InstructionScreen, screenOutcome } from '../guardrails/instructions.ts';
import type { RunChecks } from '../state/types.ts';
import { classify } from './failure.ts';
import type { CallTiming } from './result.ts';

// Runs one read. The same read never runs twice in a request, and a temporary failure is
// tried again.

/** The most retries for one call. */
const RETRIES_PER_CALL = 2;

const OUT_OF_TIME: ToolOutcome = {
  ok: false,
  error: { code: 'out_of_time', message: 'This took too long; finish with what you have.' },
};

export interface ReadRun {
  ctx: ToolContext;
  spent: Spent;
  checks: RunChecks;
  cache: CallCache<ToolOutcome>;
  retry: RetryPolicy;
  screen: InstructionScreen;
  /** What the instruction check said about each item. */
  screened: Map<string, boolean>;
}

/** How failed reads are tried again. */
export interface RetryPolicy {
  baseMs: number;
  random: () => number;
  /** The most retries in one run. */
  max: number;
  /** Never wait past this time, so there is enough left for the answer. */
  until: Date;
}

/** What the tool returned, or the unexpected error it threw. */
export type CallResult = { outcome: ToolOutcome } | { failure: unknown };

export async function runRead(
  clock: Clock,
  run: ReadRun,
  call: ToolCall,
  tool: ReadTool,
): Promise<CallTiming & { result: CallResult }> {
  const startedAt = clock.now();
  // A plan looks nothing up, so it is never cached or tried again.
  const isLookup = call.name !== planTool.name;

  const known = isLookup ? run.cache.get(call) : undefined;
  if (known !== undefined) {
    return { result: { outcome: known }, startedAt, latencyMs: 0, cached: true, retries: 0 };
  }

  run.spent.toolCalls += 1;
  let result = await callTool(tool, run.ctx, call.input);
  let retries = 0;
  while (isLookup && isTemporary(result) && (await mayRetry(clock, run, retries))) {
    retries += 1;
    run.spent.retries += 1;
    result = await callTool(tool, run.ctx, call.input);
  }

  if ('outcome' in result) {
    // If a read still fails after its retries, remember that and don't try it again in this run.
    if (isLookup && (result.outcome.ok || isTemporary(result))) {
      run.cache.set(call, result.outcome);
    }
    // Wait before adding, because other reads change this number at the same time.
    const unchecked = await screenOutcome(run.screen, run.screened, result.outcome);
    run.checks.unchecked += unchecked;
  }

  const latencyMs = clock.now().getTime() - startedAt.getTime();
  return { result, startedAt, latencyMs, cached: false, retries };
}

/** Calls the tool, but stops waiting for it when time runs out. */
function callTool(tool: ReadTool, ctx: ToolContext, input: unknown): Promise<CallResult> {
  const called = tool.call(ctx, input).then(
    (outcome): CallResult => ({ outcome }),
    // Let the other calls finish before the run fails.
    (failure: unknown): CallResult => ({ failure }),
  );
  return Promise.race([called, outOfTime(ctx.signal)]);
}

function outOfTime(signal: AbortSignal): Promise<CallResult> {
  if (signal.aborted) return Promise.resolve({ outcome: OUT_OF_TIME });
  return new Promise((resolve) =>
    signal.addEventListener('abort', () => resolve({ outcome: OUT_OF_TIME }), { once: true }),
  );
}

/** A failure that may go away, so it is worth trying again. */
const isTemporary = (result: CallResult): boolean =>
  'outcome' in result &&
  !result.outcome.ok &&
  classify(result.outcome.error.code, 'read') === 'transient';

/** Waits before the next try. Returns false when there are no retries or no time left. */
async function mayRetry(clock: Clock, run: ReadRun, retries: number): Promise<boolean> {
  const { retry, spent, ctx } = run;
  if (retries >= RETRIES_PER_CALL || spent.retries >= retry.max) return false;

  const wait = backoffMs(retries, retry.baseMs, retry.random);
  if (clock.now().getTime() + wait > retry.until.getTime()) return false;

  await pause(wait, ctx.signal);
  return !ctx.signal.aborted;
}
