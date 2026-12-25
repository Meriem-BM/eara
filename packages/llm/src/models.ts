import type {
  AddressChecker,
  ChatModel,
  ContradictionChecker,
  EmailAskChecker,
  Embedder,
  Extractor,
  InstructionCheck,
  LiveTranscriber,
  QueryPlanner,
  ReplyReader,
  Resolver,
  Speaker,
  VoiceAnswerer,
} from '@eara/core';
import type { CallLogger, CallName } from '@eara/prompts';
import { createChatModel } from './agent/chat-model.ts';
import { createEmailAskChecker } from './agent/email-ask.ts';
import { createInstructionCheck } from './agent/instruction-check.ts';
import { createReplyReader } from './agent/reply-reader.ts';
import { createAddressChecker } from './meeting/address.ts';
import { createVoiceAnswerer } from './meeting/answerer.ts';
import { createContradictionChecker } from './meeting/contradictions.ts';
import { createPlanner } from './meeting/planner.ts';
import { createEmbedder } from './memory/embedder.ts';
import { createExtractor } from './memory/extractor.ts';
import { createResolver } from './memory/resolver.ts';
import { logModelCallToConsole } from './setup/call-log.ts';
import { type LlmEnv, type ModelRef, type SpeechEnv, smallModelOf } from './setup/config.ts';
import { MODEL_PRICES } from './setup/prices.ts';
import { type PromptedModel, type PromptedTask, promptedModel } from './setup/prompted-model.ts';
import { earaPrompts, loadPrompt } from './setup/prompts.ts';
import { createModelRegistry } from './setup/registry.ts';
import type { TaskOptions } from './setup/task.ts';
import { createSpeaker } from './speech/speaker.ts';
import { createTranscriber } from './speech/transcriber.ts';

/** How long each quick check may take. Someone is waiting for most of them. */
const TIMEOUT_MS = {
  emailAsk: 10_000,
  /** One try, in a chat. After this the reply is read as an ordinary message. */
  reply: 3_000,
  /** Part of a step's own time. After this the texts count as unchecked. */
  instructions: 5_000,
  /** Any longer and the person has already repeated themselves. */
  address: 1_500,
  /** Someone is waiting in silence. */
  voicePlan: 3_000,
};

export interface Models {
  // Memory
  embedder: Embedder;
  extractor: Extractor;
  resolver: Resolver;

  // The agent
  /** One call for each step of its loop. */
  agent: ChatModel;
  /** Does the newest email ask Eara something? */
  emailAsk: EmailAskChecker;
  /** What a short reply means, when the agent's word lists don't know it. */
  replies: ReplyReader;
  /** Which texts a tool read try to give the agent orders. */
  instructions: InstructionCheck;

  // Live meetings
  /** Is someone working from a fact that has changed? */
  checker: ContradictionChecker;
  /** Was a line said to Eara, when her name was misheard? */
  addressChecker: AddressChecker;
  voiceAnswerer: VoiceAnswerer;
  /** What to search memory for. */
  voicePlanner: QueryPlanner;
}

export interface SpeechModels {
  transcriber: LiveTranscriber;
  speaker: Speaker;
}

/** Every model Eara uses. It reads the prompts too, so a missing one stops startup. */
export async function createModels(
  env: LlmEnv,
  log: CallLogger = logModelCallToConsole,
  onFailure?: (call: CallName) => void,
): Promise<Models> {
  const registry = createModelRegistry(env);
  const prompts = earaPrompts(log, MODEL_PRICES, onFailure);
  const small = smallModelOf(env);
  const voice = env.MODEL_VOICE ?? small;

  const task = async (
    name: string,
    modelRef: ModelRef,
    timeoutMs = env.LLM_TIMEOUT_MS,
  ): Promise<TaskOptions> => ({
    model: registry.languageModel(modelRef),
    modelRef,
    prompt: await loadPrompt(name),
    timeoutMs,
    prompts,
  });
  const spokenTask = async (name: string, timeoutMs: number): Promise<TaskOptions> => ({
    ...(await task(name, voice, timeoutMs)),
    model: registry.realtimeLanguageModel(voice),
  });

  return {
    embedder: createEmbedder({
      model: registry.embeddingModel(env.MODEL_EMBED),
      modelRef: env.MODEL_EMBED,
      timeoutMs: env.LLM_TIMEOUT_MS,
      prompts,
    }),
    extractor: createExtractor(await task('extract', env.MODEL_EXTRACT)),
    resolver: createResolver(await task('resolve', env.MODEL_RESOLVE)),

    agent: createChatModel(await task('agent', env.MODEL_AGENT)),
    emailAsk: createEmailAskChecker(await task('email-ask', small, TIMEOUT_MS.emailAsk)),
    replies: createReplyReader(await task('reply', small, TIMEOUT_MS.reply)),
    instructions: createInstructionCheck(
      await task('instructions', small, TIMEOUT_MS.instructions),
    ),

    checker: createContradictionChecker(await task('check', small)),
    addressChecker: createAddressChecker(await spokenTask('address', TIMEOUT_MS.address)),
    voiceAnswerer: createVoiceAnswerer(await spokenTask('voice-answer', env.VOICE_TIMEOUT_MS)),
    voicePlanner: createPlanner(await spokenTask('plan', TIMEOUT_MS.voicePlan)),
  };
}

/** Speech for live meetings, both ways, from Deepgram. */
export function createSpeechModels(env: SpeechEnv): SpeechModels {
  return {
    transcriber: createTranscriber({ apiKey: env.DEEPGRAM_API_KEY, model: env.VOICE_STT_MODEL }),
    speaker: createSpeaker({ apiKey: env.DEEPGRAM_API_KEY, voice: env.VOICE_TTS_VOICE }),
  };
}

/** One prompt on one model, for a task that isn't Eara's own, like the evals' judge. */
export function createPromptedModel(
  env: LlmEnv,
  task: PromptedTask & { modelRef: ModelRef },
  log: CallLogger = logModelCallToConsole,
): PromptedModel {
  return promptedModel(task, {
    model: createModelRegistry(env).languageModel(task.modelRef),
    timeoutMs: env.LLM_TIMEOUT_MS,
    prompts: earaPrompts(log),
  });
}
