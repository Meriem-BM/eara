import { EaraError } from '@eara/core';
import { generateText, type LanguageModel, NoObjectGeneratedError, Output } from 'ai';
import type { z } from 'zod';
import { type RetryOptions, withRetries } from './retry.ts';
import { recordCall, type Telemetry } from './telemetry.ts';

export interface StructuredCall<S extends z.ZodType> extends RetryOptions {
  task: string;
  model: LanguageModel;
  modelRef: string;
  /** The versioned prompt file. Instructions only: never source text. */
  system: string;
  /** The source material, delimited; treated by the prompt as data. */
  userMessage: string;
  /** The model-facing schema (an object, every field required). */
  schema: S;
  telemetry: Telemetry;
  /** Left to the provider's default when unset. */
  temperature?: number;
  /** Left to the model's default when unset. Live voice sets 'none': thinking costs the moment. */
  reasoningEffort?: 'none' | 'low';
}

/** The one place a language model is called. Output is schema-checked by the SDK and again here. */
export async function callStructured<S extends z.ZodType>(
  call: StructuredCall<S>,
): Promise<z.infer<S>> {
  const startedAt = performance.now();
  let result: Awaited<ReturnType<typeof generateText>>;
  try {
    result = await withRetries(call, (abortSignal) =>
      generateText({
        model: call.model,
        system: call.system,
        prompt: call.userMessage,
        output: Output.object({ schema: call.schema, name: call.task }),
        ...(call.temperature === undefined ? {} : { temperature: call.temperature }),
        ...(call.reasoningEffort === undefined
          ? {}
          : { providerOptions: { openai: { reasoningEffort: call.reasoningEffort } } }),
        maxRetries: 0,
        abortSignal,
      }),
    );
  } catch (error) {
    if (NoObjectGeneratedError.isInstance(error)) {
      throw new EaraError(
        'model_output_invalid',
        `${call.task}: model output did not match the schema`,
      );
    }
    throw error;
  }
  recordCall(call.telemetry, {
    task: call.task,
    model: call.modelRef,
    inputTokens: result.usage.inputTokens ?? 0,
    cachedInputTokens: result.usage.inputTokenDetails.cacheReadTokens ?? 0,
    outputTokens: result.usage.outputTokens ?? 0,
    startedAt,
  });
  const parsed = call.schema.safeParse(result.output);
  if (!parsed.success) {
    throw new EaraError(
      'model_output_invalid',
      `${call.task}: model output did not match the schema`,
    );
  }
  return parsed.data;
}
