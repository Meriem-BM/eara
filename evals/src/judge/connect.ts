import { join } from 'node:path';
import { createPromptedModel, type LlmEnv, loadPrompt } from '@eara/llm';
import type { CallLogger } from '@eara/prompts';
import type { JudgeEnv } from '../config/env.ts';
import { type AgenticJudge, createAgenticJudge } from './agentic.ts';
import { createJudge, type Judge } from './judge.ts';

const PROMPTS_DIR = join(import.meta.dirname, '../../prompts');
const PROMPT_VERSION = 1;

/** One judge prompt on its model: the answer judge's, unless a task names its own. */
function judgeModels(env: JudgeEnv, llmEnv: LlmEnv, log: CallLogger) {
  const answerJudge = env.MODEL_JUDGE ?? env.MODEL_ANSWER;
  return async (task: string, modelRef = answerJudge) =>
    createPromptedModel(
      llmEnv,
      {
        task,
        modelRef,
        prompt: await loadPrompt(task, PROMPT_VERSION, PROMPTS_DIR),
        promptVersion: PROMPT_VERSION,
        temperature: env.JUDGE_TEMPERATURE,
      },
      log,
    );
}

/** The judge on its real models. */
export async function connectJudge(env: JudgeEnv, llmEnv: LlmEnv, log: CallLogger): Promise<Judge> {
  const model = judgeModels(env, llmEnv, log);
  return createJudge({
    grader: await model('judge-answer'),
    matcher: await model(
      'judge-recall',
      env.MODEL_JUDGE_RECALL ?? env.MODEL_JUDGE ?? env.MODEL_ANSWER,
    ),
  });
}

/** The judges of agent runs: its plan, whether it did the task, and whether it fits the place. */
export async function connectAgenticJudge(
  env: JudgeEnv,
  llmEnv: LlmEnv,
  log: CallLogger,
): Promise<AgenticJudge> {
  const model = judgeModels(env, llmEnv, log);
  const [plan, task, channel] = await Promise.all([
    model('judge-plan'),
    model('judge-task'),
    model('judge-channel'),
  ]);
  return createAgenticJudge({ plan, task, channel });
}
