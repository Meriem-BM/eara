import { createOpenAI } from '@ai-sdk/openai';
import {
  createGateway,
  defaultEmbeddingSettingsMiddleware,
  defaultSettingsMiddleware,
  type EmbeddingModel,
  type LanguageModel,
  wrapEmbeddingModel,
  wrapLanguageModel,
} from 'ai';
import type { LlmEnv, ModelRef } from './config.ts';

/** Written out because the build can't name the SDK's own model types. */
export interface Providers {
  languageModel(ref: ModelRef): LanguageModel;
  embeddingModel(ref: ModelRef): EmbeddingModel;
  /** The same models, on the route that starts to answer sooner. */
  realtimeLanguageModel(ref: ModelRef): LanguageModel;
}

type Keys = Pick<LlmEnv, 'AI_GATEWAY_API_KEY' | 'OPENAI_API_KEY'>;

/** The gateway when it has a key. Live meetings stay on OpenAI directly when that has one too. */
export function connectProviders(keys: Keys): Providers {
  const openai = keys.OPENAI_API_KEY === undefined ? null : connectOpenAI(keys.OPENAI_API_KEY);
  const gateway =
    keys.AI_GATEWAY_API_KEY === undefined ? null : connectGateway(keys.AI_GATEWAY_API_KEY);

  if (gateway !== null && openai !== null) {
    return { ...gateway, realtimeLanguageModel: openai.realtimeLanguageModel };
  }
  const only = gateway ?? openai;
  if (only === null) throw new Error('No key to reach the models with');
  return only;
}

function connectOpenAI(apiKey: string): Providers {
  const openai = createOpenAI({ apiKey });
  return {
    languageModel: (ref) => openai(modelOf(ref)),
    embeddingModel: (ref) => openai.embeddingModel(modelOf(ref)),
    // Measured on one model and prompt: a short call takes 0.7 to 0.9 s on OpenAI's chat API,
    // and 1.2 to 1.5 s on its responses API, which is the default.
    realtimeLanguageModel: (ref) => openai.chat(modelOf(ref)),
  };
}

/** Only through providers that keep nothing of what we send. With none, the call is refused. */
const PRIVATELY = { providerOptions: { gateway: { zeroDataRetention: true } } };

function connectGateway(apiKey: string): Providers {
  const gateway = createGateway({ apiKey });
  const languageModel = (ref: ModelRef) =>
    wrapLanguageModel({
      model: gateway.languageModel(gatewayIdOf(ref)),
      middleware: defaultSettingsMiddleware({ settings: PRIVATELY }),
    });
  return {
    languageModel,
    embeddingModel: (ref) =>
      wrapEmbeddingModel({
        model: gateway.embeddingModel(gatewayIdOf(ref)),
        middleware: defaultEmbeddingSettingsMiddleware({ settings: PRIVATELY }),
      }),
    realtimeLanguageModel: languageModel,
  };
}

const modelOf = (ref: ModelRef) => ref.slice('openai:'.length);

/** The gateway writes "openai/<model>" where we write "openai:<model>". */
const gatewayIdOf = (ref: ModelRef) => ref.replace(':', '/');
