import type { BoundPrompt, Prompts } from '@eara/prompts';
import type { LanguageModel, LanguageModelUsage } from 'ai';
import type { z } from 'zod';
import { PROMPT_VERSION } from './prompts.ts';

/** What a task always needs, whichever model it runs on. */
interface TaskSettings {
  /** Its folder in prompts/, and its name in logs and version labels. */
  name: string;
  /** For each try. LLM_TIMEOUT_MS when it isn't set. */
  timeoutMs?: number;
  /** Tries after the first. Fewer where a late answer is no use. */
  retries?: number;
  /** 'none' where there is no time to think. */
  reasoningEffort?: 'none' | 'low';
  /** On the API that starts to answer sooner, for a live meeting. */
  realtime?: boolean;
}

/** What it is given at startup. */
export interface TaskOptions {
  model: LanguageModel;
  modelRef: string;
  prompt: string;
  timeoutMs: number;
  prompts: Prompts;
  /** The first wait before a retry. Tests shorten it. */
  retryDelayMs?: number;
}

export type Task = TaskSettings & TaskOptions;

export interface TaskDefinition<T> extends TaskSettings {
  create(options: TaskOptions): T;
}

/** Keeps a task's settings beside its code. models.ts gives it a model. */
export const defineTask = <T>(
  settings: TaskSettings,
  create: (task: Task) => T,
): TaskDefinition<T> => ({
  ...settings,
  create: (options) => create({ ...settings, ...options }),
});

/** The task's prompt on its model, called like a function. */
export function promptOf<S extends z.ZodType>(task: Task, output: S): BoundPrompt<S> {
  const { name, prompt, reasoningEffort, model, modelRef, timeoutMs, retries, retryDelayMs } = task;
  return task.prompts
    .define({
      name,
      version: PROMPT_VERSION,
      text: prompt,
      output,
      ...(reasoningEffort === undefined ? {} : { reasoningEffort }),
    })
    .on({ model, modelRef, timeoutMs, retries, retryDelayMs });
}

/** Logs a call made without `promptOf`, and says what it used. */
export function recordUsage(task: Task, usage: LanguageModelUsage, startedAt: number) {
  const inputTokens = usage.inputTokens ?? 0;
  const cachedInputTokens = usage.inputTokenDetails.cacheReadTokens ?? 0;
  const outputTokens = usage.outputTokens ?? 0;
  const cost = task.prompts.record({
    task: task.name,
    model: task.modelRef,
    inputTokens,
    cachedInputTokens,
    outputTokens,
    startedAt,
  });
  return { inputTokens, cachedInputTokens, outputTokens, costUsd: cost ?? null };
}
