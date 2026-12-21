import type { BoundPrompt, Prompts } from '@eara/prompts';
import type { LanguageModel } from 'ai';
import type { z } from 'zod';

/** What every model task is built from: its model, its prompt, and the shared prompts kit. */
export interface TaskOptions {
  model: LanguageModel;
  modelRef: string;
  prompt: string;
  promptVersion: number;
  timeoutMs: number;
  /** Tries after the first; the kit's limit when left out. */
  retries?: number;
  prompts: Prompts;
}

/** How a task runs: fewer tries where a late answer is no answer, no thinking where it costs the moment. */
interface Tuning {
  retries?: number;
  reasoningEffort?: 'none' | 'low';
}

/** The task's prompt on its model, called like a function. */
export function promptOf<S extends z.ZodType>(
  name: string,
  options: TaskOptions,
  output: S,
  tuning: Tuning = {},
): BoundPrompt<S> {
  const { model, modelRef, prompt, promptVersion, timeoutMs, prompts } = options;
  const retries = options.retries ?? tuning.retries;
  return prompts
    .define({
      name,
      version: promptVersion,
      text: prompt,
      output,
      ...(tuning.reasoningEffort === undefined ? {} : { reasoningEffort: tuning.reasoningEffort }),
    })
    .on({ model, modelRef, timeoutMs, ...(retries === undefined ? {} : { retries }) });
}
