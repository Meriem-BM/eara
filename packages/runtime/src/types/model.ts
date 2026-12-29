import type { z } from 'zod';

// What the loop needs from outside: a model to ask, the time and new ids.

/** The model reads the conversation and chooses which tools to call. The loop runs them. */
export interface ChatModel {
  readonly version: string;
  step(input: StepInput): Promise<StepOutput>;
}

export interface StepInput {
  messages: readonly ChatMessage[];
  tools: readonly ToolSpec[];
  /** The tools the model may call at this step. All of them when left out. */
  only?: readonly string[];
  /** Stops the call when the run is out of time. It isn't tried again. */
  signal?: AbortSignal;
}

export interface StepOutput {
  /** At least one, because finishing is a tool too. */
  toolCalls: ToolCall[];
  /** All of them, the cached ones too. */
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
  /** Null when we don't know the model's price. */
  costUsd: number | null;
}

export type ChatMessage =
  | { role: 'user'; content: string }
  | { role: 'assistant'; toolCalls: readonly ToolCall[] }
  | { role: 'tool'; results: readonly ToolResult[] };

/** A tool as the model sees it. */
export interface ToolSpec {
  name: string;
  description: string;
  input: z.ZodType;
}

export interface ToolCall {
  id: string;
  name: string;
  /** As the model wrote it, not checked yet. */
  input: unknown;
}

export interface ToolResult {
  callId: string;
  name: string;
  /** What the model reads: JSON text, marked as data. */
  output: string;
  isError: boolean;
  /** A shorter version, for when space is tight. */
  brief?: string;
}

/** The time and new ids come from outside, so tests can fix them and every run is the same. */
export interface Clock {
  now(): Date;
}

export interface Ids {
  uuid(): string;
}
