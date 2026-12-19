import type { AgentRequest, ChatMessage, ChatModel, Clock, ToolCall } from '@eara/core';
import { LIMITS } from '../limits.ts';
import { answerTool } from '../tools/answer.ts';
import { introduceTool } from '../tools/introduce.ts';
import type { Tool, ToolContext } from '../tools/kit.ts';
import { noReplyTool } from '../tools/no-reply.ts';
import { TOOLS, toolsetFor } from '../tools/registry.ts';
import { ReplyInput, replyTool } from '../tools/reply.ts';
import { AnswerInput } from './check.ts';
import { executeCalls } from './execute.ts';
import type { Ledger } from './ledger.ts';
import { isLookup, offeredFinishes } from './policy.ts';
import { recordModelStep, type Trace } from './trace.ts';

/** How a run ends: an answer, a reply in its own words, an introduction, nothing to reply, or no steps left. */
export type Finish =
  | { kind: 'answer'; input: AnswerInput }
  | { kind: 'reply'; text: string }
  | { kind: 'no_reply' }
  | { kind: 'introduce' }
  | { kind: 'out_of_steps' };

export interface ConversationDeps {
  model: ChatModel;
  clock: Clock;
  tools?: readonly Tool[];
}

interface RunState {
  ctx: ToolContext;
  ledger: Ledger;
  trace: Trace;
  messages: ChatMessage[];
  started: Date;
}

/** The steps: ask the model, run what it called, show it the results; until it finishes. */
export async function converse(
  deps: ConversationDeps,
  request: AgentRequest,
  run: RunState,
): Promise<Finish> {
  const limits = LIMITS[request.surface];
  const toolset = toolsetFor(
    request.surface,
    // Private: nobody but the asker will see the answer.
    { allowNoReply: request.allowNoReply, private: request.scope.listenerIds === undefined },
    deps.tools ?? TOOLS,
  );
  const byName = new Map(toolset.map((tool) => [tool.name, tool]));
  const finishing = toolset.filter((tool) => tool.effect === 'terminal').map((tool) => tool.name);

  for (let step = 1; step <= limits.maxSteps; step += 1) {
    const elapsed = deps.clock.now().getTime() - run.started.getTime();
    const last = step === limits.maxSteps || elapsed >= limits.timeMs;
    const offered = offeredFinishes(finishing, {
      last,
      readMemory: run.ledger.all().length > 0,
      looked: run.trace.steps.some(isLookup),
    });
    const calledAt = deps.clock.now();
    const output = await deps.model.step({
      messages: run.messages,
      tools: toolset,
      ...(last ? { only: offered } : {}),
    });
    recordModelStep(run.trace, output, calledAt, deps.clock.now().getTime() - calledAt.getTime());
    run.messages.push({ role: 'assistant', toolCalls: output.toolCalls });

    const calls = output.toolCalls.slice(0, limits.maxCallsPerStep);
    const finish = finishingCall(calls, offered);
    if (finish !== null) return finish;
    if (last) return { kind: 'out_of_steps' };

    const results = await executeCalls(
      deps.clock,
      run,
      byName,
      output.toolCalls,
      limits.maxCallsPerStep,
    );
    run.messages.push({ role: 'tool', results });
  }
  return { kind: 'out_of_steps' };
}

/** The first well-formed finishing call that is offered ends the run; the step's other calls are dropped. */
function finishingCall(calls: readonly ToolCall[], offered: readonly string[]): Finish | null {
  for (const call of calls) {
    if (!offered.includes(call.name)) continue;
    if (call.name === noReplyTool.name && noReplyTool.input.safeParse(call.input).success)
      return { kind: 'no_reply' };
    if (call.name === introduceTool.name && introduceTool.input.safeParse(call.input).success)
      return { kind: 'introduce' };
    if (call.name === replyTool.name) {
      const parsed = ReplyInput.safeParse(call.input);
      if (parsed.success) return { kind: 'reply', text: parsed.data.text };
    }
    if (call.name === answerTool.name) {
      const parsed = AnswerInput.safeParse(call.input);
      if (parsed.success) return { kind: 'answer', input: parsed.data };
    }
  }
  return null;
}
