import type { CallLogger } from '@eara/prompts';
import type { z } from 'zod';
import type { LlmEnv, ModelRef } from './config.ts';
import { earaPrompts, labelOf, logModelCallToConsole } from './prompts.ts';
import { connectProviders } from './providers.ts';
import type { TaskOptions } from './task.ts';

/** One prompt on one model, asked with a new schema each time. The evals' judge needs that. */
export interface PromptedModel {
  readonly version: string;
  ask<S extends z.ZodType>(userMessage: string, schema: S): Promise<z.infer<S>>;
}

interface PromptedTask {
  task: string;
  modelRef: string;
  prompt: string;
  /** Some models refuse a temperature, so it is only sent when set. */
  temperature?: number | undefined;
}

export const promptedModel = (
  { task, modelRef, prompt, temperature }: PromptedTask,
  { model, timeoutMs, prompts }: Pick<TaskOptions, 'model' | 'timeoutMs' | 'prompts'>,
): PromptedModel => ({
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
});

/** The same, on its real model. */
export const createPromptedModel = (
  env: LlmEnv,
  task: PromptedTask & { modelRef: ModelRef },
  log: CallLogger = logModelCallToConsole,
): PromptedModel =>
  promptedModel(task, {
    model: connectProviders(env).languageModel(task.modelRef),
    timeoutMs: env.LLM_TIMEOUT_MS,
    prompts: earaPrompts({ log }),
  });
