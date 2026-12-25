import { createOpenAI } from '@ai-sdk/openai';
import { createProviderRegistry, type EmbeddingModel, type LanguageModel } from 'ai';
import type { LlmEnv, ModelRef } from './config.ts';

/** Written out because the build can't name the SDK's own model types. */
export interface ModelRegistry {
  languageModel(ref: ModelRef): LanguageModel;
  embeddingModel(ref: ModelRef): EmbeddingModel;
  /** The same models, on an API that starts to answer sooner. */
  realtimeLanguageModel(ref: ModelRef): LanguageModel;
}

/** Every provider Eara can use, by the prefix of a ModelRef. */
export function createModelRegistry(env: Pick<LlmEnv, 'OPENAI_API_KEY'>): ModelRegistry {
  const openai = createOpenAI({ apiKey: env.OPENAI_API_KEY });
  const registry = createProviderRegistry({ openai });

  return {
    languageModel: (ref) => registry.languageModel(ref),
    embeddingModel: (ref) => registry.embeddingModel(ref),
    // Measured on one model and prompt: a short call takes 0.7 to 0.9 s on OpenAI's chat API,
    // and 1.2 to 1.5 s on its responses API, which is the default.
    realtimeLanguageModel: (ref) => openai.chat(ref.slice('openai:'.length)),
  };
}
