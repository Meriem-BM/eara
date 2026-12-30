import type { ChatModel, Clock, StepOutput, ToolCall } from '@eara/core';
import { fitContext, type Limits, type Spent } from '@eara/runtime';
import { isSaid } from '../../tools/citable.ts';
import { draftFollowUpTool, FollowUpInput } from '../../tools/meeting/follow-up.ts';
import {
  AnswerInput,
  answerTool,
  ClarifyInput,
  clarifyTool,
  introduceTool,
  ReplyInput,
  replyTool,
} from '../../tools/run/finish.ts';
import { LAST_STEP_NOTE } from '../evaluate/progress.ts';
import type { Finish } from '../machine.ts';
import { recordModelStep } from '../tracing/trace.ts';
import type { RunState } from '../types/state.ts';
import type { Toolset } from '../types/steps.ts';
import { isLookup, offeredFinishes } from './tool-policy.ts';

// Takes one step with the model.

interface StepOptions {
  toolset: Toolset;
  limits: Limits;
  /** The model may only end the run now. */
  finishOnly: boolean;
  signal: AbortSignal;
}

/**
 * Reads how the run should end from each finishing tool. Returns null when the input is
 * invalid.
 */
const FINISHES: Readonly<Record<string, (call: ToolCall) => Finish | null>> = {
  [introduceTool.name]: (call) =>
    introduceTool.input.safeParse(call.input).success ? { kind: 'introduce' } : null,
  [replyTool.name]: (call) => {
    const parsed = ReplyInput.safeParse(call.input);
    return parsed.success ? { kind: 'reply', text: parsed.data.text } : null;
  },
  [draftFollowUpTool.name]: (call) => {
    const parsed = FollowUpInput.safeParse(call.input);
    return parsed.success ? { kind: 'follow_up', who: parsed.data.who } : null;
  },
  [clarifyTool.name]: (call) => {
    const parsed = ClarifyInput.safeParse(call.input);
    return parsed.success
      ? { kind: 'clarify', question: parsed.data.question, callId: call.id }
      : null;
  },
  [answerTool.name]: (call) => {
    const parsed = AnswerInput.safeParse(call.input);
    return parsed.success ? { kind: 'answer', input: parsed.data, callId: call.id } : null;
  },
};

/**
 * Asks the model what to do next. The run ends if it picked a valid way to finish. Otherwise
 * we run the tools it asked for.
 */
export async function takeStep(
  deps: { model: ChatModel; clock: Clock },
  run: RunState,
  { toolset, limits, finishOnly, signal }: StepOptions,
): Promise<{ finish: Finish | null; calls: ToolCall[] }> {
  const offered = offeredFinishes(toolset.finishing, {
    last: finishOnly,
    readMemory: run.evidence.all().some((item) => !isSaid(item)),
    looked: run.trace.steps.some(isLookup),
    clarified: run.clarifications > 0,
  });

  const context = fitContext(run.messages, limits.contextTokens);
  const calledAt = deps.clock.now();
  const output = await deps.model.step({
    // It is only true of this step, so it is never saved with the rest.
    messages: finishOnly
      ? [...context.messages, { role: 'user', content: LAST_STEP_NOTE }]
      : context.messages,
    tools: toolset.tools,
    signal,
    ...(finishOnly ? { only: offered } : {}),
  });

  recordModelStep(run.trace, output, {
    at: calledAt,
    latencyMs: deps.clock.now().getTime() - calledAt.getTime(),
    contextTokens: context.tokens,
    shortened: context.shortened,
  });
  addToSpent(run.spent, output);
  run.messages.push({ role: 'assistant', toolCalls: output.toolCalls });

  const finish = finishingCall(output.toolCalls.slice(0, limits.maxCallsPerStep), offered);
  return { finish, calls: output.toolCalls };
}

function addToSpent(spent: Spent, output: StepOutput): void {
  spent.steps += 1;
  spent.inputTokens += output.inputTokens;
  spent.outputTokens += output.outputTokens;
  if (output.costUsd !== null) spent.costUsd = (spent.costUsd ?? 0) + output.costUsd;
}

/** The first valid finishing call ends the run. Other calls in that step are ignored. */
function finishingCall(calls: readonly ToolCall[], offered: readonly string[]): Finish | null {
  for (const call of calls) {
    const finish = offered.includes(call.name) ? FINISHES[call.name]?.(call) : undefined;
    if (finish) return finish;
  }
  return null;
}
