import type { Clock, ToolCall, ToolResult } from '@eara/core';
import type { ActionTool, Tool } from '../../tools/definition.ts';
import { planTool } from '../../tools/run/plan.ts';
import { type ActionDeps, gateAction, type Proposal } from '../actions/gate.ts';
import { PROPOSED_OUTPUT, recordToolStep } from '../tracing/trace.ts';
import { type CallResult, type ReadRun, runRead } from './reads.ts';
import { type CallTiming, type ResultRun, resultFor } from './result.ts';
import { verdictOn } from './tool-policy.ts';

// Runs the tool calls of one step at the same time. The model gets the results in the order
// it asked.

export interface ToolRun extends ReadRun, Omit<ResultRun, 'screened'> {
  actions: ActionDeps;
  /** The longest result we show the model. */
  resultChars: number;
}

/** A call that ran, was refused, or is waiting for a yes. */
interface Finished extends CallTiming {
  call: ToolCall;
  result: CallResult | { proposal: Proposal };
}

/**
 * Runs the step's calls and returns their results in order. If a change is waiting for a
 * yes, it is returned separately and has no result yet.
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
  const state = { maxCallsPerStep, planned };
  const asked = calls.map((call, position) => ({
    call,
    verdict: verdictOn(tools.get(call.name), call, { ...state, position }),
  }));
  const firstAction = asked.find(
    ({ verdict }) => 'run' in verdict && verdict.run.effect === 'action',
  );

  const finished = await Promise.all(
    asked.map(async (each): Promise<Finished> => {
      const { call, verdict } = each;
      if ('refuse' in verdict) {
        const result = { outcome: { ok: false, error: verdict.refuse } } as const;
        return { call, result, startedAt: clock.now(), latencyMs: 0, cached: false, retries: 0 };
      }
      const tool = verdict.run;
      const ran =
        tool.effect === 'action'
          ? await runAction(clock, run, call, tool, each === firstAction)
          : await runRead(clock, run, call, tool);
      return { call, ...ran };
    }),
  );
  // A change may affect what we read earlier, so clear the cache.
  if (calls.some((call) => tools.get(call.name)?.effect === 'action')) run.cache.clear();

  // Record every call before failing the run, so the trace is complete.
  const results = publish(run, tools, finished);
  for (const { result } of finished) if ('failure' in result) throw result.failure;

  const proposals = finished.flatMap(({ result }) => ('proposal' in result ? result.proposal : []));
  return { results, proposal: proposals[0] ?? null };
}

/** Sends a change through the gate. */
async function runAction(
  clock: Clock,
  run: ToolRun,
  call: ToolCall,
  tool: ActionTool,
  first: boolean,
): Promise<Omit<Finished, 'call'>> {
  run.spent.toolCalls += 1;
  const startedAt = clock.now();
  // Something may be a hidden order, so ask before making any change.
  const cautious = run.checks.flagged > 0 || run.checks.unchecked > 0;
  const result = await gateAction(run.actions, run.ctx, tool, call, { first, cautious }).catch(
    (failure: unknown) => ({ failure }),
  );
  const latencyMs = clock.now().getTime() - startedAt.getTime();
  return { result, startedAt, latencyMs, cached: false, retries: 0 };
}

/** Adds results in the order the calls were asked, because they share one evidence. */
function publish(
  run: ToolRun,
  tools: ReadonlyMap<string, Tool>,
  finished: readonly Finished[],
): ToolResult[] {
  const results: ToolResult[] = [];
  for (const { call, result, ...timing } of finished) {
    if ('outcome' in result) {
      const effect = tools.get(call.name)?.effect === 'action' ? 'action' : 'read';
      results.push(resultFor(run, call, result.outcome, effect, timing, run.resultChars));
      continue;
    }
    // A proposed change gets its result when the asker answers. A failed call fails the run.
    const proposed = 'proposal' in result;
    recordToolStep(run.trace, call, {
      output: proposed ? PROPOSED_OUTPUT : null,
      found: 0,
      receiptIds: [],
      errorCode: proposed ? null : 'unexpected_error',
      ...timing,
    });
  }
  return results;
}
