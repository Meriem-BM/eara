import { join } from 'node:path';
import { createPromptedModel, type LlmEnv, loadPrompt, type PromptedModel } from '@eara/llm';
import type { CallLogger } from '@eara/prompts';
import type { JudgeEnv } from '../config/env.ts';
import { type AgenticJudge, createAgenticJudge } from './agentic.ts';
import { type AuthorsJudges, createAuthorsJudges } from './authors.ts';
import { createJudge, type Judge } from './judge.ts';

const PROMPTS_DIR = join(import.meta.dirname, '../../prompts');

/** One prompt on its model: the answer judge's, unless it names its own. */
function promptedModels(env: JudgeEnv, llmEnv: LlmEnv, log: CallLogger) {
  const answerJudge = env.MODEL_JUDGE ?? env.MODEL_AGENT;
  return async (task: string, modelRef = answerJudge, temperature = env.JUDGE_TEMPERATURE) =>
    createPromptedModel(
      llmEnv,
      {
        task,
        modelRef,
        prompt: await loadPrompt(task, PROMPTS_DIR),
        temperature,
      },
      log,
    );
}

/** The judge on its real models. */
export async function connectJudge(env: JudgeEnv, llmEnv: LlmEnv, log: CallLogger): Promise<Judge> {
  const model = promptedModels(env, llmEnv, log);
  // Both run once per ingest, so a stronger model costs little.
  const oncePerIngest = env.MODEL_JUDGE_RECALL ?? env.MODEL_JUDGE ?? env.MODEL_AGENT;
  return createJudge({
    grader: await model('judges/answer'),
    matcher: await model('judges/recall', oncePerIngest),
    memory: await model('judges/memory', oncePerIngest),
  });
}

/** The judges of agent runs: the plan, the task, how the reply fits its place, and questions back. */
export async function connectAgenticJudge(
  env: JudgeEnv,
  llmEnv: LlmEnv,
  log: CallLogger,
): Promise<AgenticJudge> {
  const model = promptedModels(env, llmEnv, log);
  const [plan, task, channel, question] = await Promise.all([
    model('judges/plan'),
    model('judges/task'),
    model('judges/channel'),
    model('judges/question'),
  ]);
  return createAgenticJudge({ plan, task, channel, question });
}

/** The public benchmarks' own judges, on their authors' models. */
export async function connectAuthorsJudges(
  env: JudgeEnv,
  llmEnv: LlmEnv,
  log: CallLogger,
): Promise<AuthorsJudges> {
  const model = promptedModels(env, llmEnv, log);
  // The authors ask at temperature 0.
  const forLongMemEval = (prompt: string) =>
    model(`judges/longmemeval/${prompt}`, env.MODEL_JUDGE_LONGMEMEVAL, 0);
  const [answer, temporal, update, preference, unanswerable, groupMemBench] = await Promise.all([
    forLongMemEval('answer'),
    forLongMemEval('temporal'),
    forLongMemEval('update'),
    forLongMemEval('preference'),
    forLongMemEval('unanswerable'),
    model('judges/groupmembench', env.MODEL_JUDGE_GROUPMEMBENCH),
  ]);
  return createAuthorsJudges({
    longMemEval: { answer, temporal, update, preference, unanswerable },
    groupMemBench,
  });
}

/** One call and no tools, on Eara's own model to be fair: what Eara is compared with. */
export interface Answerers {
  /** From lines of the meetings. */
  transcript: PromptedModel;
  /** From what GroupMemBench's keyword search found. */
  keyword: PromptedModel;
  /** From nothing, to see what the model already knew. */
  closedBook: PromptedModel;
}

export async function connectAnswerers(
  env: JudgeEnv,
  llmEnv: LlmEnv,
  log: CallLogger,
): Promise<Answerers> {
  const model = promptedModels(env, llmEnv, log);
  const [transcript, keyword, closedBook] = await Promise.all([
    model('answers/from-transcript', env.MODEL_AGENT),
    model('answers/groupmembench', env.MODEL_AGENT),
    model('answers/closed-book', env.MODEL_AGENT),
  ]);
  return { transcript, keyword, closedBook };
}
