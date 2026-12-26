import { type EnvSource, readEnv } from '@eara/config';
import { z } from 'zod';

/** "provider:model", like "openai:<model id>". A new provider goes here and in providers.ts. */
export const ModelRef = z.templateLiteral([z.enum(['openai']), ':', z.string().min(1)]);
export type ModelRef = z.infer<typeof ModelRef>;

const LlmEnv = z.object({
  OPENAI_API_KEY: z.string().min(1),
  MODEL_EXTRACT: ModelRef,
  MODEL_RESOLVE: ModelRef,
  MODEL_AGENT: ModelRef,
  MODEL_EMBED: ModelRef,
  /** Small checks, made often, so a cheap model. MODEL_RESOLVE when it isn't set. */
  MODEL_SMALL: ModelRef.optional(),
  /** Live meetings, where a fast first word matters most. The small model when it isn't set. */
  MODEL_VOICE: ModelRef.optional(),
  /** A spoken answer that takes longer than this is too late to say. */
  VOICE_TIMEOUT_MS: z.coerce.number().int().positive().default(8_000),
  LLM_TIMEOUT_MS: z.coerce.number().int().positive().default(60_000),
});
export type LlmEnv = z.infer<typeof LlmEnv>;

const SpeechEnv = z.object({
  DEEPGRAM_API_KEY: z.string().min(1),
  VOICE_STT_MODEL: z.string().min(1).default('flux-general-en'),
  VOICE_TTS_VOICE: z.string().min(1).default('flux-hannah-en'),
});
export type SpeechEnv = z.infer<typeof SpeechEnv>;

export const readLlmEnv = (source: EnvSource): LlmEnv => readEnv(LlmEnv, source);

export const readSpeechEnv = (source: EnvSource): SpeechEnv => readEnv(SpeechEnv, source);

export const smallModelOf = (env: LlmEnv): ModelRef => env.MODEL_SMALL ?? env.MODEL_RESOLVE;
