import type { BoundPrompt, Prompts } from '@eara/prompts';
import type { LanguageModel } from 'ai';
import type { z } from 'zod';
import { PROMPT_VERSION } from './prompts.ts';

/** What every task is built from. */
export interface TaskOptions {
  model: LanguageModel;
  modelRef: string;
  prompt: string;
  timeoutMs: number;
  prompts: Prompts;
}

interface Tuning {
  /** Tries after the first. Fewer where a late answer is no use. */
  retries?: number;
  /** 'none' where there is no time to think. */
  reasoningEffort?: 'none' | 'low';
}

/** The task's prompt on its model, called like a function. */
export function promptOf<S extends z.ZodType>(
  name: string,
  { model, modelRef, prompt, timeoutMs, prompts }: TaskOptions,
  output: S,
  { retries, reasoningEffort }: Tuning = {},
): BoundPrompt<S> {
  return prompts
    .define({
      name,
      version: PROMPT_VERSION,
      text: prompt,
      output,
      ...(reasoningEffort === undefined ? {} : { reasoningEffort }),
    })
    .on({ model, modelRef, timeoutMs, retries });
}
