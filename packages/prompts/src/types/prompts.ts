import type { LanguageModel } from 'ai';
import type { z } from 'zod';
import type { PromptError } from '../errors.ts';
import type { RetryOptions } from '../retry.ts';
import type { CallFailure, CallLogger, CallUsage, PromptCall } from './calls.ts';
import type { PriceTable } from './prices.ts';

/** A prompt as written: its versioned text and what it must answer with. */
export interface PromptDefinition<S extends z.ZodType> {
  name: string;
  version: number;
  /** Instructions only: the source material goes in each run's message. */
  text: string;
  output: S;
  temperature?: number;
  reasoningEffort?: 'none' | 'low';
}

/** The model a prompt runs on, and how long and how often it may try. */
export interface ModelBinding extends Omit<RetryOptions, 'signal'> {
  model: LanguageModel;
  /** How the model is named in versions, logs and prices ("openai:<model>"). */
  modelRef: string;
}

/** A prompt on a model: call it like a function. */
export interface BoundPrompt<S extends z.ZodType> {
  /** Saved with what it produces: `name@v1-<hash>/<model>`. */
  readonly version: string;
  run(message: string, options?: Pick<PromptCall<S>, 'signal' | 'onCost'>): Promise<z.infer<S>>;
}

export interface Prompt<S extends z.ZodType> {
  readonly name: string;
  on(binding: ModelBinding): BoundPrompt<S>;
}

export interface PromptsOptions {
  /** Each call's counts and timings, never its content. */
  log: CallLogger;
  /** Told of each call that failed after its retries, unless its caller gave up on it. */
  onFailure?: (call: CallFailure) => void;
  /** Prices by model ref, for each call's cost. None known when left out. */
  prices?: PriceTable;
  /** Your own error for an expected failure, where callers already know how to handle one. */
  toError?: (error: PromptError) => Error;
}

export interface Prompts {
  define<S extends z.ZodType>(definition: PromptDefinition<S>): Prompt<S>;
  /** A one-off call with its own schema, for a caller that asks many (an eval's judge). */
  call<S extends z.ZodType>(call: PromptCall<S>): Promise<z.infer<S>>;
  /** For model calls that aren't one prompt and one answer: tool steps, streams, embeddings. */
  withRetries<T>(
    options: RetryOptions & { task: string; modelRef: string },
    attempt: (signal: AbortSignal) => Promise<T>,
  ): Promise<T>;
  /** Logs such a call. Its cost, when the model's price is known. */
  record(usage: CallUsage): number | undefined;
}
