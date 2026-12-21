import type {
  AddressChecker,
  Answerer,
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
import type { CallLogger } from '@eara/prompts';
import type { LlmEnv, ModelRef } from './runtime/config.ts';
import { type PromptedModel, type PromptedTask, promptedModel } from './runtime/prompted-model.ts';
import { earaPrompts, loadPrompt } from './runtime/prompts.ts';
import { createModelRegistry } from './runtime/registry.ts';
import { readSpeechEnv, type SpeechEnv } from './runtime/speech-config.ts';
import { logModelCallToConsole } from './runtime/telemetry.ts';
import { createAddressChecker } from './tasks/address/checker.ts';
import { createChatModel } from './tasks/agent/chat-model.ts';
import { createAnswerer } from './tasks/answer/answerer.ts';
import { createContradictionChecker } from './tasks/contradiction/checker.ts';
import { createEmailAskChecker } from './tasks/email-ask/checker.ts';
import { createEmbedder } from './tasks/embed/embedder.ts';
import { createExtractor } from './tasks/extract/extractor.ts';
import { createInstructionCheck } from './tasks/instructions/check.ts';
import { createPlanner } from './tasks/plan/planner.ts';
import { createReplyReader } from './tasks/reply/reader.ts';
import { createResolver } from './tasks/resolve/resolver.ts';
import { auraSpeaker } from './tasks/speech/aura.ts';
import { fluxTranscriber } from './tasks/speech/flux.ts';
import { createVoiceAnswerer } from './tasks/voice/answerer.ts';

export { type LlmEnv, ModelRef, readLlmEnv } from './runtime/config.ts';
export type { PromptedModel } from './runtime/prompted-model.ts';
export { loadPrompt } from './runtime/prompts.ts';
export { logModelCalls, logModelCallToConsole } from './runtime/telemetry.ts';
export { readSpeechEnv, type SpeechEnv };

/** Prompt versions in use. Changing a prompt's meaning = a new file and a bump here. */
const PROMPTS = {
  extract: 1,
  resolve: 1,
  plan: 1,
  answer: 1,
  check: 1,
  address: 1,
  'voice-answer': 1,
  agent: 1,
  'email-ask': 1,
  reply: 1,
  instructions: 1,
} as const;

export interface Models {
  embedder: Embedder;
  extractor: Extractor;
  resolver: Resolver;
  planner: QueryPlanner;
  answerer: Answerer;
  /** The agent's model: one call per step of its loop. */
  agent: ChatModel;
  /** Email to the assistant: does the newest message ask it something? */
  emailAsk: EmailAskChecker;
  /** A short reply the agent's word lists don't know: a yes, a no, "try again", in any language. */
  replies: ReplyReader;
  /** Items a tool read that try to give the agent orders, in any language. */
  instructions: InstructionCheck;
  /** Live meetings: talk that works from a changed record. */
  checker: ContradictionChecker;
  /** Live meetings: was a line the name matcher missed said to Eara? */
  addressChecker: AddressChecker;
  /** Live meetings: the spoken answer. */
  voiceAnswerer: VoiceAnswerer;
  /** Live meetings: the same plan prompt on the voice model, for memory's find. */
  voicePlanner: QueryPlanner;
}

/** Builds every model adapter. Loads the prompts, so a missing one fails startup. */
export async function createModels(
  env: LlmEnv,
  log: CallLogger = logModelCallToConsole,
): Promise<Models> {
  const registry = createModelRegistry(env);
  const prompts = earaPrompts(log);
  const timeoutMs = env.LLM_TIMEOUT_MS;
  const task = async (name: keyof typeof PROMPTS, modelRef: LlmEnv['MODEL_EXTRACT']) => ({
    model: registry.languageModel(modelRef),
    modelRef,
    prompt: await loadPrompt(name, PROMPTS[name]),
    promptVersion: PROMPTS[name],
    timeoutMs,
    prompts,
  });
  const voiceRef = env.MODEL_VOICE ?? env.MODEL_CHECK ?? env.MODEL_RESOLVE;
  const [
    extract,
    resolve,
    plan,
    answer,
    check,
    address,
    voiceAnswer,
    agent,
    emailAsk,
    reply,
    instructions,
  ] = await Promise.all([
    task('extract', env.MODEL_EXTRACT),
    task('resolve', env.MODEL_RESOLVE),
    task('plan', env.MODEL_PLAN),
    task('answer', env.MODEL_ANSWER),
    task('check', env.MODEL_CHECK ?? env.MODEL_RESOLVE),
    task('address', voiceRef),
    task('voice-answer', voiceRef),
    task('agent', env.MODEL_AGENT ?? env.MODEL_ANSWER),
    // A small judgement, like a plan: the plan model is enough.
    task('email-ask', env.MODEL_PLAN),
    // A few words to place: the cheap check model.
    task('reply', env.MODEL_CHECK ?? env.MODEL_PLAN),
    // Run on every read: the cheap check model.
    task('instructions', env.MODEL_CHECK ?? env.MODEL_PLAN),
  ]);
  const voice = { timeoutMs: env.VOICE_TIMEOUT_MS };
  const realtime = { model: registry.realtimeLanguageModel(voiceRef) };
  return {
    embedder: createEmbedder({
      model: registry.embeddingModel(env.MODEL_EMBED),
      modelRef: env.MODEL_EMBED,
      timeoutMs,
      prompts,
    }),
    extractor: createExtractor(extract),
    resolver: createResolver(resolve),
    planner: createPlanner(plan),
    answerer: createAnswerer(answer),
    agent: createChatModel(agent),
    emailAsk: createEmailAskChecker({ ...emailAsk, timeoutMs: 10_000 }),
    // Read before the run's own deadline starts, while someone waits in a chat: one try, and
    // past this the reply goes on as an ordinary message.
    replies: createReplyReader({ ...reply, timeoutMs: 3_000, retries: 0 }),
    // Inside a step's time: past this, the patterns' verdict stands.
    instructions: createInstructionCheck({ ...instructions, timeoutMs: 5_000 }),
    checker: createContradictionChecker(check),
    // Longer than this and the person has already repeated themselves.
    addressChecker: createAddressChecker({ ...address, ...realtime, timeoutMs: 1_500 }),
    voiceAnswerer: createVoiceAnswerer({ ...voiceAnswer, ...realtime, ...voice }),
    voicePlanner: createPlanner({
      ...plan,
      ...realtime,
      modelRef: voiceRef,
      timeoutMs: 3_000,
      live: true,
    }),
  };
}

/** One prompt on one model, for a task that isn't the product's. */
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

export interface SpeechModels {
  transcriber: LiveTranscriber;
  speaker: Speaker;
}

/** Live meeting speech: Deepgram Flux in, Aura-2 out. */
export function createSpeechModels(env: SpeechEnv): SpeechModels {
  return {
    transcriber: fluxTranscriber({ apiKey: env.DEEPGRAM_API_KEY, model: env.VOICE_STT_MODEL }),
    speaker: auraSpeaker({ apiKey: env.DEEPGRAM_API_KEY, voice: env.VOICE_TTS_VOICE }),
  };
}
