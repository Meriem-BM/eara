import type { Prompts } from '@eara/prompts';
import type { LanguageModel } from 'ai';
import type { z } from 'zod';
import { labelOf } from './prompts.ts';

/** One prompt on one model, asked with a new schema each time. The evals' judge needs that. */
export interface PromptedModel {
  readonly version: string;
  ask<S extends z.ZodType>(userMessage: string, schema: S): Promise<z.infer<S>>;
}

export interface PromptedTask {
  task: string;
  modelRef: string;
  prompt: string;
  /** Some models refuse a temperature, so it is only sent when set. */
  temperature?: number | undefined;
}

export function promptedModel(
  { task, modelRef, prompt, temperature }: PromptedTask,
  { model, timeoutMs, prompts }: { model: LanguageModel; timeoutMs: number; prompts: Prompts },
): PromptedModel {
  return {
    version: labelOf(task, { prompt, modelRef }),
    ask: (userMessage, schema) =>
      prompts.call({
        task,
        model,
        modelRef,
        timeoutMs,
        system: prompt,
        userMessage,
        schema,
        temperature,
      }),
  };
}
