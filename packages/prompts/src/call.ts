import {
  generateText,
  type LanguageModel,
  type LanguageModelUsage,
  NoObjectGeneratedError,
  NoOutputGeneratedError,
  Output,
} from 'ai';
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

/** One structured call. The SDK checks the output against the schema, and we check it again. */
export async function callPrompt<S extends z.ZodType>(
  call: PromptCall<S>,
  report: { log: CallLogger; prices: PriceTable },
): Promise<z.infer<S>> {
  const startedAt = performance.now();

  const count = (usage: LanguageModelUsage) => {
    const cost = recordCall(report.log, report.prices, {
      task: call.task,
      model: call.modelRef,
      inputTokens: usage.inputTokens ?? 0,
      cachedInputTokens: usage.inputTokenDetails.cacheReadTokens ?? 0,
      outputTokens: usage.outputTokens ?? 0,
      startedAt,
    });
    if (cost !== undefined) call.onCost?.(cost);
  };

  try {
    const result = await withRetries(call, (abortSignal) =>
      generateText({
        model: call.model,
        system: call.system,
        prompt: call.userMessage,
        // Providers refuse a slash in a name, which a prompt in a folder has.
        output: Output.object({ schema: call.schema, name: call.task.replaceAll('/', '_') }),
        ...(call.temperature === undefined ? {} : { temperature: call.temperature }),
        ...(call.reasoningEffort === undefined
          ? {}
          : { providerOptions: { openai: { reasoningEffort: call.reasoningEffort } } }),
        // We retry ourselves. The SDK would retry anything, and keep the prompt in its error.
        maxRetries: 0,
        abortSignal,
      }),
    );
    count(result.usage);
    const parsed = call.schema.safeParse(result.output);
    if (parsed.success) return parsed.data;
  } catch (error) {
    // Output that isn't the JSON we asked for was still paid for.
    if (NoObjectGeneratedError.isInstance(error)) {
      if (error.usage !== undefined) count(error.usage);
    } else if (!NoOutputGeneratedError.isInstance(error)) {
      throw error;
    }
  }
  throw new PromptError(
    'output_invalid',
    `${call.task}: model output did not match the schema`,
    'bad_output',
  );
}
