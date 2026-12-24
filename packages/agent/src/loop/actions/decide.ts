import type { AgentOperation, AgentOperations, Clock, OperationStatus } from '@eara/core';
import type { Tool, ToolContext, ToolOutcome } from '../../tools/definition.ts';
import { executeOnce, settledOutcome } from './execute.ts';

// Applies the asker's answer to a change Eara proposed.

export const DECLINED = 'declined';

/** The asker said yes, now or before. */
const APPROVED: ReadonlySet<OperationStatus> = new Set([
  'approved',
  'executing',
  'applied',
  'failed',
]);

const EXPIRED: ToolOutcome = {
  ok: false,
  error: {
    code: 'expired',
    message: 'It waited too long for their yes, so it was not done. They can ask again.',
  },
};

const NOT_DONE: ToolOutcome = {
  ok: false,
  error: { code: 'not_done', message: 'Not done: they replied instead of saying yes or no.' },
};

export interface DecisionDeps {
  operations: AgentOperations;
  clock: Clock;
}

/**
 * A yes makes the change once, or returns the result if it was already made. Anything else
 * cancels it. Returns `declined` when they said no and nothing was done.
 */
export async function applyDecision(
  deps: DecisionDeps,
  ctx: ToolContext,
  tool: Tool | undefined,
  operation: AgentOperation,
  decision: 'yes' | 'no' | null,
): Promise<ToolOutcome | typeof DECLINED> {
  const now = deps.clock.now();
  const verdict: 'approved' | 'declined' = decision === 'yes' ? 'approved' : 'declined';
  const moved = await deps.operations.decide(ctx.scope, operation.id, verdict, now);

  // If it didn't move, it was decided before or has expired. Read what really happened,
  // because another job with the same yes may have finished first.
  const current = moved
    ? { ...operation, status: verdict }
    : await deps.operations.get(ctx.scope, operation.id);
  const status = current?.status ?? 'expired';

  if (decision === 'yes') {
    if (!APPROVED.has(status) || tool?.effect !== 'action') return EXPIRED;
    // Use the current time, because the yes may come long after the run started.
    return executeOnce(deps, { ...ctx, now }, tool, operation);
  }

  // If the change was already made, say so, even when they didn't say yes.
  if (status === 'applied' || status === 'executing') return settledOutcome(current);
  return decision === 'no' ? DECLINED : NOT_DONE;
}
