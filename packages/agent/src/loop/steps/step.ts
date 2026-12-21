import type { ChatModel, Clock, ToolCall } from '@eara/core';
import type { Limits } from '@eara/runtime';
import { fitContext } from '@eara/runtime';
import type { Tool } from '../../tools/definition.ts';
import {
  AnswerInput,
  answerTool,
  ClarifyInput,
  clarifyTool,
  introduceTool,
  noReplyTool,
  ReplyInput,
  replyTool,
} from '../../tools/run/finish.ts';
import type { Finish } from '../machine.ts';
import { recordModelStep } from '../record/trace.ts';
import type { RunState } from '../state/run-state.ts';
import { isLookup, offeredFinishes } from './rules.ts';

/** The tools on offer for this request, and the ones that end the run. */
export interface Toolset {
  tools: readonly Tool[];
  byName: ReadonlyMap<string, Tool>;
  finishing: readonly string[];
  /** The tools that change something. */
  actions: ReadonlySet<string>;
}

/**
 * One model step: what it may call, the call, what it spent. Ends the run when it made
 * a well-formed finishing call that was offered; otherwise its calls are to be run.
 */
export async function takeStep(
  deps: { model: ChatModel; clock: Clock },
  run: RunState,
  {
    toolset,
    limits,
    finishOnly,
    signal,
  }: {
    toolset: Toolset;
    limits: Limits;
    finishOnly: boolean;
    signal: AbortSignal;
  },
): Promise<{ finish: Finish | null; calls: ToolCall[] }> {
  const offered = offeredFinishes(toolset.finishing, {
    last: finishOnly,
    readMemory: run.ledger.all().length > 0,
    looked: run.trace.steps.some(isLookup),
    clarified: run.clarifications > 0,
  });
  const context = fitContext(run.messages, limits.contextTokens);
  const calledAt = deps.clock.now();
  const output = await deps.model.step({
    messages: context.messages,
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
  run.spent.steps += 1;
  run.spent.inputTokens += output.inputTokens;
  run.spent.outputTokens += output.outputTokens;
  if (output.costUsd !== null) run.spent.costUsd = (run.spent.costUsd ?? 0) + output.costUsd;
  run.messages.push({ role: 'assistant', toolCalls: output.toolCalls });

  const finish = finishingCall(output.toolCalls.slice(0, limits.maxCallsPerStep), offered);
  return { finish, calls: output.toolCalls };
}

/** Each finishing tool, read from its call: null when the call isn't well formed. */
const FINISHES: Readonly<Record<string, (call: ToolCall) => Finish | null>> = {
  [noReplyTool.name]: (call) =>
    noReplyTool.input.safeParse(call.input).success ? { kind: 'no_reply' } : null,
  [introduceTool.name]: (call) =>
    introduceTool.input.safeParse(call.input).success ? { kind: 'introduce' } : null,
  [replyTool.name]: (call) => {
    const parsed = ReplyInput.safeParse(call.input);
    return parsed.success ? { kind: 'reply', text: parsed.data.text } : null;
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

/** The first well-formed finishing call that is offered ends the run; the step's other calls are dropped. */
function finishingCall(calls: readonly ToolCall[], offered: readonly string[]): Finish | null {
  for (const call of calls) {
    const finish = offered.includes(call.name) ? FINISHES[call.name]?.(call) : undefined;
    if (finish) return finish;
  }
  return null;
}
