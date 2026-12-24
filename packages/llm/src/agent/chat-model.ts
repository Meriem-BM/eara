import type { ChatMessage, ChatModel, StepInput, ToolSpec } from '@eara/runtime';
import { generateText, jsonSchema, type ModelMessage, type ToolSet, tool } from 'ai';
import { z } from 'zod';
import { labelOf } from '../setup/prompts.ts';
import type { TaskOptions } from '../setup/task.ts';

interface ChatModelOptions extends TaskOptions {
  /** The first wait before a retry. Tests shorten it. */
  retryDelayMs?: number;
}

/**
 * The agent's model, called once for each step. It only says which tools to call. The agent checks
 * and runs them, so a bad call becomes a result the model can fix in its next step.
 */
export function createChatModel(options: ChatModelOptions): ChatModel {
  const { model, modelRef, prompt, prompts } = options;

  return {
    version: labelOf('agent', options),

    step: async (input) => {
      const startedAt = performance.now();
      const result = await prompts.withRetries(
        { ...options, task: 'agent', signal: input.signal },
        (abortSignal) =>
          generateText({
            model,
            system: prompt,
            messages: input.messages.map(toModelMessage),
            tools: toolSet(offered(input)),
            toolChoice: 'required',
            maxRetries: 0,
            abortSignal,
          }),
      );

      const inputTokens = result.usage.inputTokens ?? 0;
      const outputTokens = result.usage.outputTokens ?? 0;
      const cost = prompts.record({
        task: 'agent',
        model: modelRef,
        inputTokens,
        cachedInputTokens: result.usage.inputTokenDetails.cacheReadTokens ?? 0,
        outputTokens,
        startedAt,
      });

      return {
        toolCalls: result.toolCalls.map((call) => ({
          id: call.toolCallId,
          name: call.toolName,
          input: call.input,
        })),
        inputTokens,
        outputTokens,
        costUsd: cost ?? null,
      };
    },
  };
}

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
