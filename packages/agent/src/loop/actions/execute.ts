import { type AgentOperations, type Clock, Receipt } from '@eara/core';
import { z } from 'zod';
import type { ActionTool, ToolContext, ToolOutcome } from '../../tools/definition.ts';

// An approved operation, carried out once. Only the caller that moves it to executing
// calls out; one whose outcome nobody knows stays executing, for the provider to settle.

export interface OperationRun {
  operations: AgentOperations;
  clock: Clock;
}

const ALREADY: ToolOutcome = {
  ok: false,
  error: { code: 'already_done', message: 'This was already carried out (or tried): not again.' },
};

const UNKNOWN: ToolOutcome = {
  ok: false,
  error: { code: 'unavailable', message: 'It may or may not have gone through.' },
};

/** Runs the approved operation `id` once; what it did, as the call's outcome. */
export async function executeOnce(
  deps: OperationRun,
  ctx: ToolContext,
  tool: ActionTool,
  operation: { id: string; input: unknown },
): Promise<ToolOutcome> {
  const { operations, clock } = deps;
  if (!(await operations.begin(ctx.scope, operation.id, clock.now()))) {
    return settledOutcome(await operations.get(ctx.scope, operation.id));
  }
  // A throw here leaves it executing: whether it happened is for the provider to say.
  const outcome = await tool.call(ctx, operation.input, operation.id);
  if (outcome.ok) {
    const receipt = { receipts: outcome.output.receipts, data: outcome.output.data ?? null };
    await operations.settle(ctx.scope, operation.id, { status: 'applied', receipt }, clock.now());
  } else if (outcome.error.code !== 'unavailable' && outcome.error.code !== 'out_of_time') {
    await operations.settle(
      ctx.scope,
      operation.id,
      { status: 'failed', receipt: null },
      clock.now(),
    );
  }
  return outcome;
}

/** What an operation another caller ran came to, told without running it again. */
export function settledOutcome(
  operation: Awaited<ReturnType<AgentOperations['get']>>,
): ToolOutcome {
  if (operation?.status === 'applied') {
    const receipts = receiptsOf(operation.receipt);
    return { ok: true, output: { receipts, data: { alreadyDone: true } } };
  }
  // Called and not settled: it may have gone through; the reconciler will say.
  if (operation?.status === 'executing') return UNKNOWN;
  return ALREADY;
}

/** What an applied operation kept: the items its call returned. */
const Kept = z.object({
  receipts: z.array(
    z.union([
      Receipt,
      z.object({ type: z.enum(['calendar', 'live']), id: z.string(), text: z.string() }),
    ]),
  ),
});

const receiptsOf = (receipt: unknown) => Kept.safeParse(receipt).data?.receipts ?? [];
