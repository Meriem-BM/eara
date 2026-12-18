import type { AgentRequest, ChatMessage, ChatModel, Clock, ToolCall, ToolResult } from '@eara/core';
import { z } from 'zod';
import { LIMITS } from '../limits.ts';
import { answerTool } from '../tools/answer.ts';
import { introduceTool } from '../tools/introduce.ts';
import type { Tool, ToolContext, ToolOutcome } from '../tools/kit.ts';
import { noReplyTool } from '../tools/no-reply.ts';
import { planTool } from '../tools/plan.ts';
import { TOOLS, toolsetFor } from '../tools/registry.ts';
import { ReplyInput, replyTool } from '../tools/reply.ts';
import { AnswerInput } from './check.ts';
import type { Ledger } from './ledger.ts';
import { isLookup } from './metrics.ts';
import { recordModelStep, recordToolStep, type Trace } from './trace.ts';
import { errorText, toolOutputText } from './transcript.ts';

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
  // By the last step it was looking something up: an introduction would be no answer.
  const ending = finishing.filter((name) => name !== introduceTool.name);

  for (let step = 1; step <= limits.maxSteps; step += 1) {
    const elapsed = deps.clock.now().getTime() - run.started.getTime();
    // The last step may only finish, so a run never just stops.
    const last = step === limits.maxSteps || elapsed >= limits.timeMs;
    // Once memory was read, an uncited reply could repeat it: only `answer` may finish.
    const readMemory = run.ledger.all().length > 0;
    // An answer, an abstention too, comes after a look: "nothing found" must mean it looked.
    const looked = run.trace.steps.some(isLookup);
    const offered = (last ? ending : finishing).filter(
      (name) =>
        !(readMemory && name === replyTool.name) && !(!looked && !last && name === answerTool.name),
    );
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

    const results = await Promise.all(
      output.toolCalls.map((call, position) =>
        position >= limits.maxCallsPerStep
          ? refused(
              run.trace,
              deps.clock.now(),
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

async function runCall(
  clock: Clock,
  run: RunState,
  tool: Tool | undefined,
  call: ToolCall,
): Promise<ToolResult> {
  const calledAt = clock.now();
  if (tool === undefined) {
    return refused(
      run.trace,
      calledAt,
      call,
      'unknown_tool',
      `There is no tool named "${call.name}".`,
    );
  }
  if (tool.effect === 'terminal') {
    // A well-formed one gets here only when it wasn't offered at this step.
    const issues = tool.input.safeParse(call.input).error;
    if (issues === undefined) {
      const why =
        tool.name === replyTool.name
          ? 'You looked up the team memory in this conversation: finish with `answer`, citing what you found, or abstain.'
          : tool.name === answerTool.name
            ? 'Look it up first: search memory (or use a more specific tool) before you answer or abstain.'
            : 'Not offered at this step.';
      return refused(run.trace, calledAt, call, 'not_offered', why);
    }
    return refused(run.trace, calledAt, call, 'invalid_input', z.prettifyError(issues));
  }
  // Nothing changes outside Eara before the run has said what it will do.
  const planned = run.trace.steps.some(
    (step) => step.kind === 'tool' && step.tool === planTool.name && step.errorCode === null,
  );
  if (tool.effect === 'action' && !planned) {
    return refused(
      run.trace,
      calledAt,
      call,
      'needs_plan',
      'Plan first: call `plan` with the steps you will take, then take them.',
    );
  }
  const outcome: ToolOutcome = await tool.call(run.ctx, call.input);
  const latencyMs = clock.now().getTime() - calledAt.getTime();
  if (!outcome.ok) {
    const output = errorText(outcome.error);
    recordToolStep(run.trace, call, {
      output,
      found: 0,
      receiptIds: [],
      errorCode: outcome.error.code,
      startedAt: calledAt,
      latencyMs,
    });
    return { callId: call.id, name: call.name, output, isError: true };
  }
  const refs = run.ledger.add(outcome.output.receipts);
  const output = toolOutputText(outcome.output, refs);
  // Nothing from a calendar is kept, not even which meetings were read.
  const fromCalendar = refs.some(({ receipt }) => receipt.type === 'calendar');
  recordToolStep(run.trace, call, {
    output: fromCalendar ? null : output,
    found: refs.length,
    // Only memory has ids to keep; a calendar or another tool's item lives in this run.
    receiptIds: refs.flatMap(({ receipt }) =>
      receipt.type === 'calendar' || receipt.type === 'live' ? [] : [receipt.id],
    ),
    errorCode: null,
    startedAt: calledAt,
    latencyMs,
  });
  return { callId: call.id, name: call.name, output, isError: false };
}

function refused(
  trace: Trace,
  at: Date,
  call: ToolCall,
  code: string,
  message: string,
): ToolResult {
  const output = errorText({ code, message });
  recordToolStep(trace, call, {
    output,
    found: 0,
    receiptIds: [],
    errorCode: code,
    startedAt: at,
    latencyMs: 0,
  });
  return { callId: call.id, name: call.name, output, isError: true };
}
