import { generateText, type LanguageModel, NoObjectGeneratedError, Output } from 'ai';
import type { z } from 'zod';
import { PromptError } from './errors.ts';
import type { PriceTable } from './prices.ts';
import { type CallLogger, recordCall } from './record.ts';
import { type RetryOptions, withRetries } from './retry.ts';

export interface PromptCall<S extends z.ZodType> extends RetryOptions {
  task: string;
  model: LanguageModel;
  modelRef: string;
  /** Instructions only: never source text. */
  system: string;
  /** The source material, delimited; the prompt treats it as data. */
  userMessage: string;
  /** The model-facing schema (an object, every field required). */
  schema: S;
  /** Left to the provider's default when unset. */
  temperature?: number | undefined;
  /** Left to the model's default when unset; 'none' where thinking costs the moment. */
  reasoningEffort?: 'none' | 'low' | undefined;
}

const invalid = (task: string) =>
  new PromptError('output_invalid', `${task}: model output did not match the schema`);

/** One structured call. Output is schema-checked by the SDK, and again here. */
export async function callPrompt<S extends z.ZodType>(
  call: PromptCall<S>,
  report: { log: CallLogger; prices: PriceTable },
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
        // Ours, not the SDK's: it would retry anything and keep the prompt in its error.
        maxRetries: 0,
        abortSignal,
      }),
    );
  } catch (error) {
    if (NoObjectGeneratedError.isInstance(error)) throw invalid(call.task);
    throw error;
  }
  recordCall(report.log, report.prices, {
    task: call.task,
    model: call.modelRef,
    inputTokens: result.usage.inputTokens ?? 0,
    cachedInputTokens: result.usage.inputTokenDetails.cacheReadTokens ?? 0,
    outputTokens: result.usage.outputTokens ?? 0,
    startedAt,
  });
  const parsed = call.schema.safeParse(result.output);
  if (!parsed.success) throw invalid(call.task);
  return parsed.data;
}
