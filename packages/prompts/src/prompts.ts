import { callPrompt } from './call.ts';
import { PromptError, reasonOf } from './errors.ts';
import { recordCall } from './record.ts';
import { withRetries } from './retry.ts';
import type { Prompts, PromptsOptions } from './types/prompts.ts';
import { versionLabel } from './version.ts';

/** Built once where the app is put together. Every prompt then shares its log and prices. */
export function createPrompts(options: PromptsOptions): Prompts {
  const report = { log: options.log, prices: options.prices ?? {} };
  const { toError, onFailure } = options;
  const watched = <T>(
    {
      task,
      modelRef,
      signal,
    }: { task: string; modelRef: string; signal?: AbortSignal | undefined },
    pending: Promise<T>,
  ): Promise<T> =>
    pending.catch((error: unknown) => {
      if (signal?.aborted !== true) onFailure?.({ task, model: modelRef, reason: reasonOf(error) });
      throw error instanceof PromptError && toError !== undefined ? toError(error) : error;
    });

  const call: Prompts['call'] = (prompt) => watched(prompt, callPrompt(prompt, report));

  return {
    define: (definition) => ({
      name: definition.name,
      on: (binding) => ({
        version: versionLabel(
          definition.name,
          definition.version,
          definition.text,
          binding.modelRef,
        ),
        run: (message, runOptions) =>
          call({
            ...binding,
            task: definition.name,
            system: definition.text,
            userMessage: message,
            schema: definition.output,
            temperature: definition.temperature,
            reasoningEffort: definition.reasoningEffort,
            signal: runOptions?.signal,
            onCost: runOptions?.onCost,
          }),
      }),
    }),
    call,
    withRetries: (retry, attempt) => watched(retry, withRetries(retry, attempt)),
    record: (usage) => recordCall(report.log, report.prices, usage),
  };
}
