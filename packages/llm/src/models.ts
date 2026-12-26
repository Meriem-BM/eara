import type {
  AddressChecker,
  ChatModel,
  ConfirmationReader,
  ContradictionChecker,
  EmailReplyChecker,
  Embedder,
  Extractor,
  InjectionCheck,
  QueryPlanner,
  Resolver,
  VoiceAnswerer,
} from '@eara/core';
import type { CallFailure, CallLogger } from '@eara/prompts';
import { agentModel } from './agent/agent-model.ts';
import { confirmationReader } from './agent/confirmation-reader.ts';
import { emailReplyChecker } from './agent/email-needs-reply.ts';
import { injectionCheck } from './agent/injection-check.ts';
import { addressChecker } from './meeting/address.ts';
import { voiceAnswerer } from './meeting/answerer.ts';
import { contradictionChecker } from './meeting/contradictions.ts';
import { queryPlanner } from './meeting/planner.ts';
import { createEmbedder } from './memory/embedder.ts';
import { extractor } from './memory/extractor.ts';
import { resolver } from './memory/resolver.ts';
import { type LlmEnv, type ModelRef, smallModelOf } from './setup/config.ts';
import { earaPrompts, loadPrompt, logModelCallToConsole } from './setup/prompts.ts';
import { connectProviders } from './setup/providers.ts';
import type { TaskDefinition } from './setup/task.ts';

export interface Models {
  // Memory
  embedder: Embedder;
  extractor: Extractor;
  resolver: Resolver;

  // The agent
  /** One call for each step of its loop. */
  agent: ChatModel;
  /** Does the newest email ask Eara something? */
  emailCheck: EmailReplyChecker;
  /** What a short reply means, when the agent's word lists don't know it. */
  replies: ConfirmationReader;
  /** Which texts a tool read try to give the agent orders. */
  instructions: InjectionCheck;

  // Live meetings
  /** Is someone working from a fact that has changed? */
  checker: ContradictionChecker;
  /** Was a line said to Eara, when her name was misheard? */
  addressChecker: AddressChecker;
  voiceAnswerer: VoiceAnswerer;
  /** What to search memory for. */
  voicePlanner: QueryPlanner;
}

/** Every model Eara uses. It reads the prompts too, so a missing one stops startup. */
export async function createModels(
  env: LlmEnv,
  log: CallLogger = logModelCallToConsole,
  onFailure: (call: CallFailure) => void = () => {},
): Promise<Models> {
  const providers = connectProviders(env);
  const prompts = earaPrompts({ log, onFailure });
  const small = smallModelOf(env);
  const voice = env.MODEL_VOICE ?? small;

  const run = async <T>(
    task: TaskDefinition<T>,
    modelRef: ModelRef,
    timeoutMs = task.timeoutMs ?? env.LLM_TIMEOUT_MS,
  ): Promise<T> =>
    task.create({
      model: task.realtime
        ? providers.realtimeLanguageModel(modelRef)
        : providers.languageModel(modelRef),
      modelRef,
      prompt: await loadPrompt(task.name),
      timeoutMs,
      prompts,
    });

  return {
    embedder: createEmbedder({
      model: providers.embeddingModel(env.MODEL_EMBED),
      modelRef: env.MODEL_EMBED,
      timeoutMs: env.LLM_TIMEOUT_MS,
      prompts,
    }),
    extractor: await run(extractor, env.MODEL_EXTRACT),
    resolver: await run(resolver, env.MODEL_RESOLVE),

    agent: await run(agentModel, env.MODEL_AGENT),
    emailCheck: await run(emailReplyChecker, small),
    replies: await run(confirmationReader, small),
    instructions: await run(injectionCheck, small),

    checker: await run(contradictionChecker, small),
    addressChecker: await run(addressChecker, voice),
    voiceAnswerer: await run(voiceAnswerer, voice, env.VOICE_TIMEOUT_MS),
    voicePlanner: await run(queryPlanner, voice),
  };
}
