import { createOpenAI } from '@ai-sdk/openai';
import { createProviderRegistry, type LanguageModel } from 'ai';
import type { LlmEnv, ModelRef } from './config.ts';

/** Every provider Eara can use, keyed by the prefix in MODEL_* ("openai:..."). */
export function createModelRegistry(env: Pick<LlmEnv, 'OPENAI_API_KEY'>) {
  const openai = createOpenAI({ apiKey: env.OPENAI_API_KEY });
  const registry = createProviderRegistry({ openai });
  return {
    languageModel: (ref: ModelRef) => registry.languageModel(ref),
    embeddingModel: (ref: ModelRef) => registry.embeddingModel(ref),
    /**
     * For live voice. OpenAI's chat API answers a short call in ~0.7–0.9 s where its
     * responses API (the default) takes ~1.2–1.5 s: measured on the same model and prompt.
     */
    realtimeLanguageModel: (ref: ModelRef): LanguageModel =>
      openai.chat(ref.slice('openai:'.length)),
  };
}
