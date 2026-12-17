import type { AgentRequest, ChatMessage, ChatModel, Clock, ToolCall, ToolResult } from '@eara/core';
import { z } from 'zod';
import { LIMITS } from '../limits.ts';
import { answerTool } from '../tools/answer.ts';
import { introduceTool } from '../tools/introduce.ts';
import type { Tool, ToolContext, ToolOutcome } from '../tools/kit.ts';
import { noReplyTool } from '../tools/no-reply.ts';
import { TOOLS, toolsetFor } from '../tools/registry.ts';
import { AnswerInput } from './check.ts';
import type { Ledger } from './ledger.ts';
import { recordModelStep, recordToolStep, type Trace } from './trace.ts';
import { errorText, toolOutputText } from './transcript.ts';

/** How a run ends: an answer, an introduction, nothing to reply, or no steps left. */
export type Finish =
  | { kind: 'answer'; input: AnswerInput }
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
  // By the last step it was looking something up: an introduction would be no answer.
  const ending = finishing.filter((name) => name !== introduceTool.name);

  for (let step = 1; step <= limits.maxSteps; step += 1) {
    const elapsed = deps.clock.now().getTime() - run.started.getTime();
    // The last step may only finish, so a run never just stops.
    const last = step === limits.maxSteps || elapsed >= limits.timeMs;
    const calledAt = deps.clock.now();
    const output = await deps.model.step({
      messages: run.messages,
      tools: toolset,
      ...(last ? { only: ending } : {}),
    });
    recordModelStep(run.trace, output, deps.clock.now().getTime() - calledAt.getTime());
    run.messages.push({ role: 'assistant', toolCalls: output.toolCalls });

    const calls = output.toolCalls.slice(0, limits.maxCallsPerStep);
    const finish = finishingCall(calls, last ? ending : finishing);
    if (finish !== null) return finish;
    if (last) return { kind: 'out_of_steps' };

    const results = await Promise.all(
      output.toolCalls.map((call, position) =>
        position >= limits.maxCallsPerStep
          ? refused(
              run.trace,
              call,
              'too_many_calls',
              `At most ${limits.maxCallsPerStep} calls a step.`,
            )
          : runCall(deps.clock, run, byName.get(call.name), call),
      ),
    );
    run.messages.push({ role: 'tool', results });
  }
  return { kind: 'out_of_steps' };
}

/** The first well-formed `answer`, `introduce` or `no_reply` call ends the run; the step's other calls are dropped. */
function finishingCall(calls: readonly ToolCall[], offered: readonly string[]): Finish | null {
  for (const call of calls) {
    if (!offered.includes(call.name)) continue;
    if (call.name === noReplyTool.name && noReplyTool.input.safeParse(call.input).success)
      return { kind: 'no_reply' };
    if (call.name === introduceTool.name && introduceTool.input.safeParse(call.input).success)
      return { kind: 'introduce' };
    if (call.name === answerTool.name) {
      const parsed = AnswerInput.safeParse(call.input);
      if (parsed.success) return { kind: 'answer', input: parsed.data };
    }
  }
  return null;
}

async function runCall(
  clock: Clock,
  run: RunState,
  tool: Tool | undefined,
  call: ToolCall,
): Promise<ToolResult> {
  if (tool === undefined) {
    return refused(run.trace, call, 'unknown_tool', `There is no tool named "${call.name}".`);
  }
  if (tool.effect === 'terminal') {
    // Only a malformed terminal call gets here: a well-formed one has already ended the run.
    const issues = tool.input.safeParse(call.input).error;
    return refused(
      run.trace,
      call,
      'invalid_input',
      issues === undefined ? 'Malformed call.' : z.prettifyError(issues),
    );
  }
  const calledAt = clock.now();
  const outcome: ToolOutcome = await tool.call(run.ctx, call.input);
  const latencyMs = clock.now().getTime() - calledAt.getTime();
  if (!outcome.ok) {
    recordToolStep(run.trace, call, [], outcome.error.code, latencyMs);
    return { callId: call.id, name: call.name, output: errorText(outcome.error), isError: true };
  }
  const refs = run.ledger.add(outcome.output.receipts);
  recordToolStep(
    run.trace,
    call,
    // Nothing from a calendar is kept, not even which meetings were read.
    refs.flatMap(({ receipt }) => (receipt.type === 'calendar' ? [] : [receipt.id])),
    null,
    latencyMs,
  );
  return {
    callId: call.id,
    name: call.name,
    output: toolOutputText(outcome.output, refs),
    isError: false,
  };
}

function refused(trace: Trace, call: ToolCall, code: string, message: string): ToolResult {
  recordToolStep(trace, call, [], code, 0);
  return { callId: call.id, name: call.name, output: errorText({ code, message }), isError: true };
}
