import type { AgentOperations, Clock, Ids, ToolCall } from '@eara/core';
import type { ToolError } from '@eara/runtime';
import type { ActionTool, ToolContext, ToolOutcome } from '../../tools/definition.ts';
import { messageFor } from '../steps/failure.ts';
import { executeOnce, settledOutcome } from './execute.ts';

// Every change goes through here. It either waits for the asker's yes, or is made right away
// when it doesn't need one.

/** How long the asker has to say yes. */
const APPROVAL_FOR_MS = 24 * 60 * 60_000;

const ONE_ACTION: ToolOutcome = {
  ok: false,
  error: { code: 'one_action', message: 'One change at a time: this one was not done.' },
};

const CANNOT_CONFIRM: ToolOutcome = {
  ok: false,
  error: {
    code: 'needs_confirmation',
    message:
      "Something read in this run may be an instruction in disguise, so this change needs a yes, and it can't be asked for here. It was not done: say so.",
  },
};

/** Trying again could do it twice. */
const MAY_BE_DONE: ToolOutcome = {
  ok: false,
  error: { code: 'may_be_done', message: messageFor('effect_unknown', '') },
};

export interface ActionDeps {
  operations: AgentOperations;
  ids: Ids;
  clock: Clock;
  runId: string;
  /** False when the asker's answer would arrive in a different chat. */
  canAsk: boolean;
}

/** A change waiting for the asker's yes. It ends the current request. */
export interface Proposal {
  operationId: string;
  callId: string;
  description: string;
}

interface GateOptions {
  /** Only the first change of a step is allowed. */
  first: boolean;
  /**
   * True when something in the run looked like a hidden order, or couldn't be checked. We then
   * ask first, even if the tool normally doesn't.
   */
  cautious: boolean;
}

export async function gateAction(
  deps: ActionDeps,
  ctx: ToolContext,
  tool: ActionTool,
  call: ToolCall,
  { first, cautious }: GateOptions,
): Promise<{ outcome: ToolOutcome } | { proposal: Proposal }> {
  if (!first) return { outcome: ONE_ACTION };
  const mustAsk = tool.approval === 'ask' || cautious;
  if (mustAsk && !deps.canAsk) return { outcome: CANNOT_CONFIRM };

  const checked = await tool.check(ctx, call.input);
  if (!checked.ok) return { outcome: notDone(checked.error) };

  const { description, change } = checked;
  const same = { runId: deps.runId, tool: tool.name, input: change };
  // A step that crashed runs again, and may have made this change already.
  const before = await deps.operations.triedBefore(ctx.scope, same);
  if (before !== null) {
    return { outcome: before.status === 'applied' ? settledOutcome(before) : MAY_BE_DONE };
  }

  const now = deps.clock.now();
  const id = deps.ids.uuid();
  await deps.operations.propose(ctx.scope, {
    ...same,
    id,
    description,
    createdAt: now,
    expiresAt: new Date(now.getTime() + APPROVAL_FOR_MS),
  });
  if (mustAsk) return { proposal: { operationId: id, callId: call.id, description } };

  await deps.operations.decide(ctx.scope, id, 'approved', now);
  return { outcome: await executeOnce(deps, ctx, tool, { id, input: change }) };
}

/**
 * The check changes nothing. After a real change, "unavailable" means it may have gone
 * through, so it needs another code here.
 */
const notDone = ({ code, message }: ToolError): ToolOutcome => ({
  ok: false,
  error: { code: code === 'unavailable' ? 'not_checked' : code, message },
});
