import type { ChatMessage, ChatModel, StepInput, ToolSpec } from '@eara/runtime';
import { generateText, jsonSchema, type ModelMessage, type ToolSet, tool } from 'ai';
import { z } from 'zod';
import { labelOf } from '../setup/prompts.ts';
import { defineTask, recordUsage } from '../setup/task.ts';

/**
 * The agent's model, called once for each step. It only says which tools to call. The agent checks
 * and runs them, so a bad call becomes a result the model can fix in its next step.
 */
export const agentModel = defineTask({ name: 'agent' }, (task): ChatModel => {
  return {
    version: labelOf(task.name, task),

    step: async (input) => {
      const startedAt = performance.now();
      const { toolCalls, usage } = await task.prompts.withRetries(
        { ...task, task: task.name, signal: input.signal },
        (abortSignal) =>
          generateText({
            model: task.model,
            system: task.prompt,
            messages: input.messages.map(toModelMessage),
            tools: toolSet(offered(input)),
            toolChoice: 'required',
            maxRetries: 0,
            abortSignal,
          }),
      );

      return {
        toolCalls: toolCalls.map((call) => ({
          id: call.toolCallId,
          name: call.toolName,
          input: call.input,
        })),
        ...recordUsage(task, usage, startedAt),
      };
    },
  };
});

/** The tools for this step. Sometimes only a few of them may be used. */
const offered = (input: StepInput): readonly ToolSpec[] =>
  input.only === undefined
    ? input.tools
    : input.tools.filter((spec) => input.only?.includes(spec.name));

/** As plain JSON schemas, so the SDK doesn't check what the model fills in. */
function toolSet(specs: readonly ToolSpec[]): ToolSet {
  const set: ToolSet = {};
  for (const spec of specs) {
    set[spec.name] = tool({
      description: spec.description,
      inputSchema: jsonSchema<Record<string, unknown>>(
        // @ts-expect-error Zod and the SDK type two versions of JSON Schema. Ours are valid in both.
        z.toJSONSchema(spec.input, { io: 'input' }),
      ),
    });
  }
  return set;
}

function toModelMessage(message: ChatMessage): ModelMessage {
  switch (message.role) {
    case 'user':
      return { role: 'user', content: message.content };
    case 'assistant':
      return {
        role: 'assistant',
        content: message.toolCalls.map((call) => ({
          type: 'tool-call',
          toolCallId: call.id,
          toolName: call.name,
          input: call.input,
        })),
      };
    case 'tool':
      return {
        role: 'tool',
        content: message.results.map((result) => ({
          type: 'tool-result',
          toolCallId: result.callId,
          toolName: result.name,
          output: result.isError
            ? { type: 'error-text', value: result.output }
            : { type: 'text', value: result.output },
        })),
      };
  }
}
