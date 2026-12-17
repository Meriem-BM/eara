import { type EnvSource, readEnv } from '@eara/config';
import { z } from 'zod';

/** "provider:model", e.g. "openai:<model id>". Adding a provider = add it here and in registry.ts. */
export const ModelRef = z.templateLiteral([z.enum(['openai']), ':', z.string().min(1)]);
export type ModelRef = z.infer<typeof ModelRef>;

const LlmEnv = z.object({
  OPENAI_API_KEY: z.string().min(1),
  MODEL_EXTRACT: ModelRef,
  MODEL_RESOLVE: ModelRef,
  MODEL_PLAN: ModelRef,
  MODEL_ANSWER: ModelRef,
  MODEL_EMBED: ModelRef,
  /** The agent: picks tools step by step and answers. Defaults to MODEL_ANSWER. */
  MODEL_AGENT: ModelRef.optional(),
  /** Live meetings: the speak-up check, run often, so a cheap model. Defaults to MODEL_RESOLVE. */
  MODEL_CHECK: ModelRef.optional(),
  /** Live meetings: spoken answers and "was that for Eara?". Fast first word matters most. Defaults to MODEL_CHECK, then MODEL_RESOLVE. */
  MODEL_VOICE: ModelRef.optional(),
  /** Live voice calls give up after this: a late answer is too late to say. */
  VOICE_TIMEOUT_MS: z.coerce.number().int().positive().default(8_000),
  LLM_TIMEOUT_MS: z.coerce.number().int().positive().default(60_000),
});
export type LlmEnv = z.infer<typeof LlmEnv>;

export const readLlmEnv = (source: EnvSource): LlmEnv => readEnv(LlmEnv, source);
