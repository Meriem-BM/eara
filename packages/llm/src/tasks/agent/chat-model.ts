import type { ChatMessage, ChatModel, StepInput, ToolSpec } from '@eara/core';
import {
  generateText,
  jsonSchema,
  type LanguageModel,
  type ModelMessage,
  type ToolSet,
  tool,
} from 'ai';
import { z } from 'zod';
import { type RetryOptions, withRetries } from '../../runtime/retry.ts';
import { recordCall, type Telemetry } from '../../runtime/telemetry.ts';
import { taskVersion } from '../../runtime/version.ts';

export interface ChatModelOptions extends RetryOptions {
  model: LanguageModel;
  modelRef: string;
  /** The agent's versioned prompt. Instructions only: questions and tool output go in messages. */
  prompt: string;
  promptVersion: number;
  telemetry: Telemetry;
}

/**
 * One model call per agent step. Tools go to the provider as schemas with no
 * `execute`, so the SDK only returns the calls; the agent validates and runs them.
 * Validation is left to the agent on purpose: a bad call becomes an error result
 * the model can fix on its next step, not an exception here.
 */
export function createChatModel(options: ChatModelOptions): ChatModel {
  return {
    version: taskVersion('agent', options.promptVersion, options.prompt, options.modelRef),
    step: async (input) => {
      const startedAt = performance.now();
      const result = await withRetries({ ...options, signal: input.signal }, (abortSignal) =>
        generateText({
          model: options.model,
          system: options.prompt,
          messages: input.messages.map(toModelMessage),
          tools: toolSet(offered(input)),
          toolChoice: 'required',
          maxRetries: 0,
          abortSignal,
        }),
      );
      const inputTokens = result.usage.inputTokens ?? 0;
      const outputTokens = result.usage.outputTokens ?? 0;
      const cost = recordCall(options.telemetry, {
        task: 'agent',
        model: options.modelRef,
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

const offered = (input: StepInput): readonly ToolSpec[] =>
  input.only === undefined
    ? input.tools
    : input.tools.filter((spec) => input.only?.includes(spec.name));

/** Plain JSON schemas: the SDK passes them on without validating the model's input. */
function toolSet(specs: readonly ToolSpec[]): ToolSet {
  const set: ToolSet = {};
  for (const spec of specs) {
    set[spec.name] = tool({
      description: spec.description,
      inputSchema: jsonSchema<Record<string, unknown>>(
        // @ts-expect-error Zod types its output as JSON Schema 2020-12 (`exclusiveMaximum` may
        // be a boolean) and the SDK types its input as draft 7; the schemas sent are valid either way.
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
