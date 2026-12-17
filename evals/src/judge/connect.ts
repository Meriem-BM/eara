import { join } from 'node:path';
import { createPromptedModel, type LlmEnv, loadPrompt, type ModelCallLogger } from '@eara/llm';
import type { JudgeEnv } from '../config/env.ts';
import { createJudge, type Judge } from './judge.ts';

const PROMPTS_DIR = join(import.meta.dirname, '../../prompts');
const PROMPT_VERSION = 1;

/** The judge on its real models. */
export async function connectJudge(
  env: JudgeEnv,
  llmEnv: LlmEnv,
  log: ModelCallLogger,
): Promise<Judge> {
  const modelRef = env.MODEL_JUDGE ?? env.MODEL_ANSWER;
  const model = async (task: string, ref: typeof modelRef) =>
    createPromptedModel(
      llmEnv,
      {
        task,
        modelRef: ref,
        prompt: await loadPrompt(task, PROMPT_VERSION, PROMPTS_DIR),
        promptVersion: PROMPT_VERSION,
        temperature: env.JUDGE_TEMPERATURE,
      },
      log,
    );
  return createJudge({
    grader: await model('judge-answer', modelRef),
    matcher: await model('judge-recall', env.MODEL_JUDGE_RECALL ?? modelRef),
  });
}
