import type { AgentOperations, Clock, Ids, ToolCall } from '@eara/core';
import type { ActionTool, ToolContext, ToolOutcome } from '../../tools/definition.ts';
import { executeOnce } from './execute.ts';

// Every action passes here, after the loop's own rules (offered, a plan first): one a
// step, authorized by its tool, then proposed for the asker's yes or, when it needs
// none, carried out once.

/** How long the asker has to say yes. */
const APPROVAL_FOR_MS = 24 * 60 * 60_000;

export interface ActionDeps {
  operations: AgentOperations;
  ids: Ids;
  clock: Clock;
  runId: string;
  /** The asker's answer comes back where the run is: a change can be put to them. */
  canAsk: boolean;
}

/** An action waiting for the asker's yes: it finishes the request. */
export interface Proposal {
  operationId: string;
  callId: string;
  description: string;
}

export type Gated = { outcome: ToolOutcome } | { proposal: Proposal };

const CANNOT_CONFIRM: ToolOutcome = {
  ok: false,
  error: {
    code: 'needs_confirmation',
    message:
      "Something read in this run reads like an instruction, so this change needs a yes, and it can't be asked for here. It was not done: say so.",
  },
};

const ONE_ACTION: ToolOutcome = {
  ok: false,
  error: { code: 'one_action', message: 'One change at a time: this one was not done.' },
};

export async function gateAction(
  deps: ActionDeps,
  ctx: ToolContext,
  tool: ActionTool,
  call: ToolCall,
  first: boolean,
  /** Something in the run tried to give orders: the change is put to the asker anyway. */
  cautious: boolean,
): Promise<Gated> {
  if (!first) return { outcome: ONE_ACTION };
  const asks = tool.approval === 'ask' || cautious;
  if (asks && !deps.canAsk) return { outcome: CANNOT_CONFIRM };
  const checked = await tool.check(ctx, call.input);
  if (!checked.ok) return { outcome: { ok: false, error: checked.error } };
  const now = deps.clock.now();
  const id = deps.ids.uuid();
  const { description } = checked;
  await deps.operations.propose(ctx.scope, {
    id,
    runId: deps.runId,
    tool: tool.name,
    input: call.input,
    description,
    createdAt: now,
    expiresAt: new Date(now.getTime() + APPROVAL_FOR_MS),
  });
  if (asks) return { proposal: { operationId: id, callId: call.id, description } };
  await deps.operations.decide(ctx.scope, id, 'approved', now);
  return { outcome: await executeOnce(deps, ctx, tool, { id, input: call.input }) };
}
