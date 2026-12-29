import { allOrNone, type EnvSource, readEnv, services } from '@eara/config';
import { ModelRef } from '@eara/llm';
import { z } from 'zod';

const JudgeEnv = z.object({
  MODEL_AGENT: ModelRef,
  /** Grades answers. Defaults to MODEL_AGENT. */
  MODEL_JUDGE: ModelRef.optional(),
  /**
   * Matches hand labels to records. Defaults to the judge. It runs once per ingest and
   * is cached, so a stronger model here costs little.
   */
  MODEL_JUDGE_RECALL: ModelRef.optional(),
  /** The judges the public benchmarks' authors use, so scores can be compared. */
  MODEL_JUDGE_LONGMEMEVAL: ModelRef.default('openai:gpt-4o'),
  MODEL_JUDGE_GROUPMEMBENCH: ModelRef.default('openai:gpt-5'),
  /** What one run may cost before it stops. */
  EVALS_MAX_COST_USD: z.coerce.number().positive().default(5),
  /** Set (e.g. 0) only when the judge model accepts a temperature. */
  JUDGE_TEMPERATURE: z.coerce.number().min(0).max(2).optional(),
});
export type JudgeEnv = z.infer<typeof JudgeEnv>;

export const readJudgeEnv = (source: EnvSource): JudgeEnv => readEnv(JudgeEnv, source);

/** Langfuse's keys, when evals' runs should be watched there too. */
const TelemetryEnv = services.Langfuse.partial().superRefine(allOrNone([services.Langfuse]));
export type TelemetryEnv = z.infer<typeof TelemetryEnv>;

export const readTelemetryEnv = (source: EnvSource): TelemetryEnv => readEnv(TelemetryEnv, source);
