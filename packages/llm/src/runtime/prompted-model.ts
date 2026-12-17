import type { LanguageModel } from 'ai';
import type { z } from 'zod';
import { callStructured } from './structured-call.ts';
import type { Telemetry } from './telemetry.ts';
import { taskVersion } from './version.ts';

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
  runtime: { model: LanguageModel; timeoutMs: number; telemetry: Telemetry },
): PromptedModel {
  return {
    version: taskVersion(task, promptVersion, prompt, modelRef),
    ask: (userMessage, schema) =>
      callStructured({
        task,
        modelRef,
        system: prompt,
        userMessage,
        schema,
        ...runtime,
        ...(temperature === undefined ? {} : { temperature }),
      }),
  };
}
