import { type AgentOperation, type AgentOperations, type Clock, Receipt } from '@eara/core';
import { z } from 'zod';
import type { ActionTool, ToolContext, ToolOutcome } from '../../tools/definition.ts';

// Makes an approved change, once. Only one caller can mark it as executing, and only that
// caller makes the change.

/** After these errors, the change may still have gone through. */
const UNCERTAIN: ReadonlySet<string> = new Set(['unavailable', 'out_of_time']);

const ALREADY: ToolOutcome = {
  ok: false,
  error: { code: 'already_done', message: 'This was already carried out (or tried): not again.' },
};

const UNKNOWN: ToolOutcome = {
  ok: false,
  error: { code: 'unavailable', message: 'It may or may not have gone through.' },
};

/** What we saved after the change was made. */
const SavedReceipt = z.object({
  receipts: z.array(
    z.union([
      Receipt,
      z.object({ type: z.enum(['calendar', 'live']), id: z.string(), text: z.string() }),
    ]),
  ),
});

/** Makes the approved change and returns what happened. */
export async function executeOnce(
  { operations, clock }: { operations: AgentOperations; clock: Clock },
  ctx: ToolContext,
  tool: ActionTool,
  { id, input }: { id: string; input: unknown },
): Promise<ToolOutcome> {
  const mine = await operations.begin(ctx.scope, id, clock.now());
  if (!mine) return settledOutcome(await operations.get(ctx.scope, id));

  // If this throws or we can't tell whether it worked, the change stays executing until a
  // scheduled check asks the provider.
  const outcome = await tool.call(ctx, input, id);
  if (outcome.ok) {
    const { receipts, data = null } = outcome.output;
    const receipt = { receipts, data };
    await operations.settle(ctx.scope, id, { status: 'applied', receipt }, clock.now());
  } else if (!UNCERTAIN.has(outcome.error.code)) {
    await operations.settle(ctx.scope, id, { status: 'failed', receipt: null }, clock.now());
  }
  return outcome;
}

/** The result of a change that was already started. Never makes it again. */
export function settledOutcome(operation: AgentOperation | null): ToolOutcome {
  switch (operation?.status) {
    case 'applied': {
      const receipts = SavedReceipt.safeParse(operation.receipt).data?.receipts ?? [];
      return { ok: true, output: { receipts, data: { alreadyDone: true } } };
    }
    case 'executing':
      return UNKNOWN;
    default:
      return ALREADY;
  }
}
