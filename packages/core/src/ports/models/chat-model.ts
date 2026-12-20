import type { z } from 'zod';

// One step of the agent: the conversation so far and the tools on offer in, the
// tools the model chose to call out. The agent runs the calls itself; the model
// never runs anything.

/** A tool as the model sees it: what it's for and what it takes. */
export interface ToolSpec {
  name: string;
  description: string;
  /** An object schema; the agent validates each call against it. */
  input: z.ZodType;
}

export interface ToolCall {
  id: string;
  name: string;
  /** As the model wrote it: unchecked until the agent validates it. */
  input: unknown;
}

export interface ToolResult {
  callId: string;
  name: string;
  /** What the model reads back: JSON text, delimited so it stays data. */
  output: string;
  isError: boolean;
  /** A shorter form, for when the context is tight: refs and first words. */
  brief?: string;
}

export type ChatMessage =
  | { role: 'user'; content: string }
  | { role: 'assistant'; toolCalls: readonly ToolCall[] }
  | { role: 'tool'; results: readonly ToolResult[] };

export interface StepInput {
  messages: readonly ChatMessage[];
  tools: readonly ToolSpec[];
  /** The tools the model may call this step; all of them when unset. */
  only?: readonly string[];
  /** Cancels the step: the run is out of time. It is not retried. */
  signal?: AbortSignal;
}

export interface StepOutput {
  /** At least one: a step must call a tool, and finishing is a tool too. */
  toolCalls: ToolCall[];
  inputTokens: number;
  outputTokens: number;
  /** Null when the model's price is unknown. */
  costUsd: number | null;
}

export interface ChatModel {
  readonly version: string;
  step(input: StepInput): Promise<StepOutput>;
}
