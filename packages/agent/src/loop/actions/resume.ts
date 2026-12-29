import type { ConfirmationReader, ToolCall } from '@eara/core';
import type { Tool, ToolContext } from '../../tools/types/tool.ts';
import { readDecision } from '../intent/read.ts';
import type { MachineState } from '../machine.ts';
import { askerReply } from '../steps/messages.ts';
import { resultFor } from '../steps/result.ts';
import type { DecisionDeps } from '../types/actions.ts';
import type { RunState } from '../types/state.ts';
import { applyDecision, DECLINED } from './decide.ts';

// Continues a paused run once the asker has answered its proposed change.

const NEXT_STEP: MachineState = { phase: 'step', finishOnly: false };

interface ResumedRun {
  state: RunState;
  ctx: ToolContext;
  tools: ReadonlyMap<string, Tool>;
  /** The longest result we show the model. */
  resultChars: number;
}

/**
 * A yes makes the change, and the model reads the result. A no ends the run. Any other reply
 * cancels the change and goes to the model, which may propose something else.
 */
export async function resumeWithAnswer(
  deps: DecisionDeps & { replies?: ConfirmationReader },
  { state, ctx, tools, resultChars }: ResumedRun,
  message: string,
): Promise<void> {
  const { pending } = state;
  state.pending = null;
  const operation =
    pending === null ? null : await deps.operations.get(ctx.scope, pending.operationId);
  if (pending === null || operation === null) {
    state.machine = NEXT_STEP;
    return;
  }

  const decision = await readDecision(deps.replies, message);
  const startedAt = deps.clock.now();
  const outcome = await applyDecision(deps, ctx, tools.get(pending.tool), operation, decision);
  if (outcome === DECLINED) {
    state.machine = { phase: 'finish', finish: { kind: 'declined' } };
    return;
  }

  // The model is still waiting for the result of the call that proposed the change.
  const call: ToolCall = { id: pending.callId, name: pending.tool, input: operation.input };
  const latencyMs = deps.clock.now().getTime() - startedAt.getTime();
  const timing = { startedAt, latencyMs, cached: false, retries: 0 };
  const result = resultFor(state, call, outcome, 'action', timing, resultChars);
  state.messages.push({ role: 'tool', results: [result] });
  if (decision !== 'yes') state.messages.push(askerReply(message));
  state.machine = NEXT_STEP;
}
