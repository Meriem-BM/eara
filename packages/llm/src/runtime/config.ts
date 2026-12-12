import { z } from 'zod';

/** "provider:model", e.g. "openai:<model id>". Adding a provider = add it here and in registry.ts. */
const ModelRef = z.templateLiteral([z.enum(['openai']), ':', z.string().min(1)]);
export type ModelRef = z.infer<typeof ModelRef>;

/** Optional, and an empty value (`MODEL_JUDGE=` as .env.example leaves it) means not set. */
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value) => (value === '' ? undefined : value), schema.optional());

const LlmEnv = z.object({
  OPENAI_API_KEY: z.string().min(1),
  MODEL_EXTRACT: ModelRef,
  MODEL_RESOLVE: ModelRef,
  MODEL_PLAN: ModelRef,
  MODEL_ANSWER: ModelRef,
  MODEL_EMBED: ModelRef,
  /** Evals only: the judge. Defaults to MODEL_ANSWER. */
  MODEL_JUDGE: optional(ModelRef),
  /** Evals only: matches hand labels to records, once per ingest. Defaults to the judge. */
  MODEL_JUDGE_RECALL: optional(ModelRef),
  /** Evals only: set (e.g. 0) only when the judge model accepts a temperature. */
  JUDGE_TEMPERATURE: optional(z.coerce.number().min(0).max(2)),
  LLM_TIMEOUT_MS: z.coerce.number().int().positive().default(60_000),
});
export type LlmEnv = z.infer<typeof LlmEnv>;

/** Parsed once at startup. Errors name the variables, never their values. */
export function readLlmEnv(source: Record<string, string | undefined>): LlmEnv {
  const parsed = LlmEnv.safeParse(source);
  if (!parsed.success) {
    const names = parsed.error.issues.map((issue) => issue.path.join('.')).join(', ');
    throw new Error(`Missing or invalid env: ${names}`);
  }
  return parsed.data;
}
