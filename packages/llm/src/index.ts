import type { Answerer, Embedder, Extractor, QueryPlanner, Resolver } from '@eara/core';
import type { LlmEnv } from './runtime/config.ts';
import { MODEL_PRICES } from './runtime/prices.ts';
import { loadPrompt } from './runtime/prompts.ts';
import { createModelRegistry } from './runtime/registry.ts';
import { logModelCallToConsole, type ModelCallLogger } from './runtime/telemetry.ts';
import { createAnswerer } from './tasks/answer/answerer.ts';
import { createEmbedder } from './tasks/embed/embedder.ts';
import { createExtractor } from './tasks/extract/extractor.ts';
import { createJudge, type Judge } from './tasks/judge/judge.ts';
import { createPlanner } from './tasks/plan/planner.ts';
import { createResolver } from './tasks/resolve/resolver.ts';

export { type LlmEnv, readLlmEnv } from './runtime/config.ts';
export type { ModelCallLog, ModelCallLogger } from './runtime/telemetry.ts';
export type {
  AnswerGrade,
  AnswerToGrade,
  Judge,
  LabelMatch,
  LabelToMatch,
  RecordToMatch,
  Verdict,
} from './tasks/judge/judge.ts';

/** Prompt versions in use. Changing a prompt's meaning = a new file and a bump here. */
const PROMPTS = { extract: 1, resolve: 1, plan: 1, answer: 1 } as const;
const JUDGE_PROMPT_VERSION = 1;

export interface Models {
  embedder: Embedder;
  extractor: Extractor;
  resolver: Resolver;
  planner: QueryPlanner;
  answerer: Answerer;
}

/** Builds every model adapter. Loads the prompts, so a missing one fails startup. */
export async function createModels(
  env: LlmEnv,
  log: ModelCallLogger = logModelCallToConsole,
): Promise<Models> {
  const registry = createModelRegistry(env);
  const telemetry = { log, prices: MODEL_PRICES };
  const timeoutMs = env.LLM_TIMEOUT_MS;
  const task = async (name: keyof typeof PROMPTS, modelRef: LlmEnv['MODEL_EXTRACT']) => ({
    model: registry.languageModel(modelRef),
    modelRef,
    prompt: await loadPrompt(name, PROMPTS[name]),
    promptVersion: PROMPTS[name],
    timeoutMs,
    telemetry,
  });
  const [extract, resolve, plan, answer] = await Promise.all([
    task('extract', env.MODEL_EXTRACT),
    task('resolve', env.MODEL_RESOLVE),
    task('plan', env.MODEL_PLAN),
    task('answer', env.MODEL_ANSWER),
  ]);
  return {
    embedder: createEmbedder({
      model: registry.embeddingModel(env.MODEL_EMBED),
      modelRef: env.MODEL_EMBED,
      timeoutMs,
      telemetry,
    }),
    extractor: createExtractor(extract),
    resolver: createResolver(resolve),
    planner: createPlanner(plan),
    answerer: createAnswerer(answer),
  };
}

/**
 * The eval judge (MODEL_JUDGE, or MODEL_ANSWER when unset). Not part of the product.
 * MODEL_JUDGE_RECALL, when set, matches labels to records: that runs once per ingest
 * and is cached, so a stronger model there costs little.
 */
export async function createEvalJudge(
  env: LlmEnv,
  log: ModelCallLogger = logModelCallToConsole,
): Promise<Judge> {
  const modelRef = env.MODEL_JUDGE ?? env.MODEL_ANSWER;
  const [gradePrompt, matchPrompt] = await Promise.all([
    loadPrompt('judge-answer', JUDGE_PROMPT_VERSION),
    loadPrompt('judge-recall', JUDGE_PROMPT_VERSION),
  ]);
  const registry = createModelRegistry(env);
  const recallRef = env.MODEL_JUDGE_RECALL;
  return createJudge({
    model: registry.languageModel(modelRef),
    modelRef,
    ...(recallRef === undefined
      ? {}
      : { match: { model: registry.languageModel(recallRef), modelRef: recallRef } }),
    gradePrompt,
    matchPrompt,
    promptVersion: JUDGE_PROMPT_VERSION,
    timeoutMs: env.LLM_TIMEOUT_MS,
    telemetry: { log, prices: MODEL_PRICES },
    ...(env.JUDGE_TEMPERATURE === undefined ? {} : { temperature: env.JUDGE_TEMPERATURE }),
  });
}
