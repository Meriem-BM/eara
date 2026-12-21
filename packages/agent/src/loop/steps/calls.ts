import type { Clock, ToolCall, ToolResult } from '@eara/core';
import { backoffMs, type CallCache, pause, type Spent } from '@eara/runtime';
import type { ActionTool, Tool, ToolContext, ToolOutcome } from '../../tools/definition.ts';
import { planTool } from '../../tools/run/plan.ts';
import { type ActionDeps, gateAction, type Proposal } from '../actions/gate.ts';
import { type InstructionScreen, screenOutcome } from '../checks/instructions.ts';
import { recordToolStep } from '../record/trace.ts';
import { classify } from '../recover/failure.ts';
import { type CallTiming, type ResultRun, resultFor } from './result.ts';
import { type CallVerdict, verdictOn } from './rules.ts';

// A step's calls: each decided on, then run side by side (a read with its cache and
// retries, an action through the gate), then published to the model in the order asked.

export interface ToolRun extends ResultRun {
  ctx: ToolContext;
  spent: Spent;
  cache: CallCache<ToolOutcome>;
  retry: RetryPolicy;
  actions: ActionDeps;
  /** The most of one result the model is shown. */
  resultChars: number;
  screen: InstructionScreen;
  screened: Map<string, boolean>;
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

/** The trace of a call put to the asker: the model reads nothing back for it yet. */
export const PROPOSED_OUTPUT = 'proposed';

type Result = { outcome: ToolOutcome } | { failure: unknown };

/** One call, done: what came of it (null for a change put to the asker), and when. */
interface Done extends CallTiming {
  call: ToolCall;
  result: Result | null;
}

const OUT_OF_TIME: ToolOutcome = {
  ok: false,
  error: { code: 'out_of_time', message: 'This took too long; finish with what you have.' },
};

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
  const done = await Promise.all(
    calls.map(async (call, position): Promise<Done> => {
      const verdict =
        verdicts[position] ?? verdictOn(undefined, call, { position, maxCallsPerStep, planned });
      if (!('run' in verdict) || verdict.run.effect !== 'action')
        return runRead(clock, run, call, verdict);
      const acted = await runAction(clock, run, call, verdict.run, position === firstAction);
      if ('proposal' in acted) {
        proposal = acted.proposal;
        return acted.done;
      }
      return acted;
    }),
  );
  // What a change touched may read differently now.
  if (calls.some((call) => tools.get(call.name)?.effect === 'action')) run.cache.clear();

  const results = publish(run, tools, done);
  // Published first, so the trace shows every call; then the run fails.
  for (const { result } of done) if (result !== null && 'failure' in result) throw result.failure;
  return { results, proposal };
}

/** An action, through the gate: done once, or put to the asker. */
async function runAction(
  clock: Clock,
  run: ToolRun,
  call: ToolCall,
  action: ActionTool,
  first: boolean,
): Promise<Done | { proposal: Proposal; done: Done }> {
  run.spent.toolCalls += 1;
  const startedAt = clock.now();
  // Something in the run tried to give orders: the change is put to the asker anyway.
  const cautious = run.checks.flagged > 0;
  const gated = await gateAction(run.actions, run.ctx, action, call, first, cautious).then(
    (gated) => gated,
    (failure: unknown) => ({ failure }),
  );
  const timing = {
    startedAt,
    latencyMs: clock.now().getTime() - startedAt.getTime(),
    cached: false,
    retries: 0,
  };
  if ('proposal' in gated)
    return { proposal: gated.proposal, done: { call, result: null, ...timing } };
  return { call, result: 'failure' in gated ? gated : { outcome: gated.outcome }, ...timing };
}

/** A read (or a refusal): from the cache when asked before, tried again after an outage. */
async function runRead(
  clock: Clock,
  run: ToolRun,
  call: ToolCall,
  verdict: CallVerdict,
): Promise<Done> {
  const startedAt = clock.now();
  const cacheable = 'run' in verdict && call.name !== planTool.name;
  const hit = cacheable ? run.cache.get(call) : undefined;
  if (hit !== undefined) {
    return { call, result: { outcome: hit }, startedAt, latencyMs: 0, cached: true, retries: 0 };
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
  // Before its result is published, so a flag counts for the actions after it.
  if ('outcome' in result) await screenOutcome(run.screen, run.screened, result.outcome);
  const latencyMs = 'refuse' in verdict ? 0 : clock.now().getTime() - startedAt.getTime();
  return { call, result, startedAt, latencyMs, cached: false, retries };
}

/** Results and trace entries in the order the calls were asked: siblings share one ledger. */
function publish(
  run: ToolRun,
  tools: ReadonlyMap<string, Tool>,
  done: readonly Done[],
): ToolResult[] {
  const results: ToolResult[] = [];
  for (const { call, result, ...timing } of done) {
    if (result === null || 'failure' in result) {
      // Proposed: it gets its result from the asker's answer. Failed: thrown after this.
      recordToolStep(run.trace, call, {
        output: result === null ? PROPOSED_OUTPUT : null,
        found: 0,
        receiptIds: [],
        errorCode: result === null ? null : 'unexpected_error',
        ...timing,
      });
      continue;
    }
    const effect = tools.get(call.name)?.effect === 'action' ? 'action' : 'read';
    results.push(resultFor(run, call, result.outcome, effect, timing, run.resultChars));
  }
  return results;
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

/** Settles when the run runs out of time; a read still going then is left behind. */
function outOfTime(signal: AbortSignal): Promise<Result> {
  if (signal.aborted) return Promise.resolve({ outcome: OUT_OF_TIME });
  return new Promise((resolve) =>
    signal.addEventListener('abort', () => resolve({ outcome: OUT_OF_TIME }), { once: true }),
  );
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
