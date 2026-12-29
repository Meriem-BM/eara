import type { LanguageModel } from 'ai';
import type { z } from 'zod';
import type { FailureReason } from '../errors.ts';
import type { RetryOptions } from '../retry.ts';

export interface PromptCall<S extends z.ZodType> extends RetryOptions {
  task: string;
  model: LanguageModel;
  modelRef: string;
  /** Instructions only: never source text. */
  system: string;
  /** The source material, delimited. The prompt treats it as data. */
  userMessage: string;
  /** The model-facing schema (an object, every field required). */
  schema: S;
  /** Left to the provider's default when unset. */
  temperature?: number | undefined;
  /** Left to the model's default when unset, or 'none' where thinking costs the moment. */
  reasoningEffort?: 'none' | 'low' | undefined;
  /** Told what the call cost, when the model's price is known, even if its output is refused. */
  onCost?: ((costUsd: number) => void) | undefined;
}

/** One line per model call: ids, counts and timings only, never prompt or output content. */
export interface CallLog {
  task: string;
  model: string;
  /** All input tokens, the cached ones included. */
  inputTokens: number;
  /** The part of the input served from the provider's prompt cache (cheaper). */
  cachedInputTokens: number;
  outputTokens: number;
  latencyMs: number;
  costUsd?: number;
}

export type CallLogger = (entry: CallLog) => void;

/** A call that failed, after its retries. */
export interface CallFailure {
  task: string;
  model: string;
  reason: FailureReason;
}

/** What one call used, as the SDK reports it, and when it started (`performance.now()`). */
export interface CallUsage {
  task: string;
  model: string;
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
  startedAt: number;
}
