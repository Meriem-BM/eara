import { allOrNone, services } from '@eara/config';
import { ModelRef } from '@eara/llm';
import { z } from 'zod';

export const JudgeEnv = z.object({
  MODEL_AGENT: ModelRef,
  /** Grades answers. Defaults to MODEL_AGENT. */
  MODEL_JUDGE: ModelRef.optional(),
  /** Judges what was remembered. Defaults to the judge. Asked once per ingest, so it can be stronger. */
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

/** Langfuse's keys, when evals' runs should be watched there too. */
export const TelemetryEnv = services.Langfuse.partial().superRefine(allOrNone([services.Langfuse]));
export type TelemetryEnv = z.infer<typeof TelemetryEnv>;
