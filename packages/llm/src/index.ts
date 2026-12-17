import type {
  AddressChecker,
  Answerer,
  ChatModel,
  ContradictionChecker,
  EmailAskChecker,
  Embedder,
  Extractor,
  LiveTranscriber,
  QueryPlanner,
  Resolver,
  Speaker,
  VoiceAnswerer,
} from '@eara/core';
import type { LlmEnv } from './runtime/config.ts';
import { MODEL_PRICES } from './runtime/prices.ts';
import { loadPrompt } from './runtime/prompts.ts';
import { createModelRegistry } from './runtime/registry.ts';
import { readSpeechEnv, type SpeechEnv } from './runtime/speech-config.ts';
import { logModelCallToConsole, type ModelCallLogger } from './runtime/telemetry.ts';
import { createAddressChecker } from './tasks/address/checker.ts';
import { createChatModel } from './tasks/agent/chat-model.ts';
import { createAnswerer } from './tasks/answer/answerer.ts';
import { createContradictionChecker } from './tasks/contradiction/checker.ts';
import { createEmailAskChecker } from './tasks/email-ask/checker.ts';
import { createEmbedder } from './tasks/embed/embedder.ts';
import { createExtractor } from './tasks/extract/extractor.ts';
import { createJudge, type Judge } from './tasks/judge/judge.ts';
import { createPlanner } from './tasks/plan/planner.ts';
import { createResolver } from './tasks/resolve/resolver.ts';
import { auraSpeaker } from './tasks/speech/aura.ts';
import { fluxTranscriber } from './tasks/speech/flux.ts';
import { createVoiceAnswerer } from './tasks/voice/answerer.ts';

export { type LlmEnv, readLlmEnv } from './runtime/config.ts';
export type { ModelCallLog, ModelCallLogger } from './runtime/telemetry.ts';
export type {
  AnswerGrade,
  AnswerToGrade,
  Judge,
  LabelMatch,
  LabelToMatch,
  RecordToMatch,
  Verdict,
} from './tasks/judge/judge.ts';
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
} as const;
const JUDGE_PROMPT_VERSION = 1;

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
  log: ModelCallLogger = logModelCallToConsole,
): Promise<Models> {
  const registry = createModelRegistry(env);
  const telemetry = { log, prices: MODEL_PRICES };
  const timeoutMs = env.LLM_TIMEOUT_MS;
  const task = async (name: keyof typeof PROMPTS, modelRef: LlmEnv['MODEL_EXTRACT']) => ({
    model: registry.languageModel(modelRef),
    modelRef,
    prompt: await loadPrompt(name, PROMPTS[name]),
    promptVersion: PROMPTS[name],
    timeoutMs,
    telemetry,
  });
  const voiceRef = env.MODEL_VOICE ?? env.MODEL_CHECK ?? env.MODEL_RESOLVE;
  const [extract, resolve, plan, answer, check, address, voiceAnswer, agent, emailAsk] =
    await Promise.all([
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
    ]);
  const voice = { timeoutMs: env.VOICE_TIMEOUT_MS };
  const realtime = { model: registry.realtimeLanguageModel(voiceRef) };
  return {
    embedder: createEmbedder({
      model: registry.embeddingModel(env.MODEL_EMBED),
      modelRef: env.MODEL_EMBED,
      timeoutMs,
      telemetry,
    }),
    extractor: createExtractor(extract),
    resolver: createResolver(resolve),
    planner: createPlanner(plan),
    answerer: createAnswerer(answer),
    agent: createChatModel(agent),
    emailAsk: createEmailAskChecker({ ...emailAsk, timeoutMs: 10_000 }),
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

/**
 * The eval judge (MODEL_JUDGE, or MODEL_ANSWER when unset). Not part of the product.
 * MODEL_JUDGE_RECALL, when set, matches labels to records: that runs once per ingest
 * and is cached, so a stronger model there costs little.
 */
export async function createEvalJudge(
  env: LlmEnv,
  log: ModelCallLogger = logModelCallToConsole,
): Promise<Judge> {
  const modelRef = env.MODEL_JUDGE ?? env.MODEL_ANSWER;
  const [gradePrompt, matchPrompt] = await Promise.all([
    loadPrompt('judge-answer', JUDGE_PROMPT_VERSION),
    loadPrompt('judge-recall', JUDGE_PROMPT_VERSION),
  ]);
  const registry = createModelRegistry(env);
  const recallRef = env.MODEL_JUDGE_RECALL;
  return createJudge({
    model: registry.languageModel(modelRef),
    modelRef,
    ...(recallRef === undefined
      ? {}
      : { match: { model: registry.languageModel(recallRef), modelRef: recallRef } }),
    gradePrompt,
    matchPrompt,
    promptVersion: JUDGE_PROMPT_VERSION,
    timeoutMs: env.LLM_TIMEOUT_MS,
    telemetry: { log, prices: MODEL_PRICES },
    ...(env.JUDGE_TEMPERATURE === undefined ? {} : { temperature: env.JUDGE_TEMPERATURE }),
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
