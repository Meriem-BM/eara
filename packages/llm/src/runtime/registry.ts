import { createOpenAI } from '@ai-sdk/openai';
import { createProviderRegistry } from 'ai';
import type { LlmEnv } from './config.ts';

/** Every provider Eara can use, keyed by the prefix in MODEL_* ("openai:..."). */
export function createModelRegistry(env: Pick<LlmEnv, 'OPENAI_API_KEY'>) {
  return createProviderRegistry({
    openai: createOpenAI({ apiKey: env.OPENAI_API_KEY }),
  });
}
