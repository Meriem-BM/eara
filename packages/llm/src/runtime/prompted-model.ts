import type { Prompts } from '@eara/prompts';
import { versionLabel } from '@eara/prompts';
import type { LanguageModel } from 'ai';
import type { z } from 'zod';

/** One prompt on one model, for a caller with a task of its own (the evals' judge). */
export interface PromptedModel {
  readonly version: string;
  ask<S extends z.ZodType>(userMessage: string, schema: S): Promise<z.infer<S>>;
}

export interface PromptedTask {
  task: string;
  modelRef: string;
  prompt: string;
  promptVersion: number;
  /** Sent only when set: some models reject a temperature. */
  temperature?: number | undefined;
}

export function promptedModel(
  { task, modelRef, prompt, promptVersion, temperature }: PromptedTask,
  runtime: { model: LanguageModel; timeoutMs: number; prompts: Prompts },
): PromptedModel {
  const { prompts, ...call } = runtime;
  return {
    version: versionLabel(task, promptVersion, prompt, modelRef),
    // Its own schema each time: a judge asks many questions of one prompt.
    ask: (userMessage, schema) =>
      prompts.call({ ...call, task, modelRef, system: prompt, userMessage, schema, temperature }),
  };
}
