import type { AgentRunTrace, Telemetry } from '@eara/core';
import { connectLangfuseFromEnv, type LangfuseConnection } from '@eara/telemetry';
import type { TelemetryEnv } from '../schemas/env.ts';

/** Eval runs carry their words: the data is made up, nobody's real words. */
export const watchEvals = (env: TelemetryEnv): LangfuseConnection | null =>
  connectLangfuseFromEnv({ ...env, TELEMETRY_ENVIRONMENT: 'eval', TELEMETRY_CONTENT: 'full' });

/** Runs happen in story time. Langfuse shows them when they really ran. */
export const atRealTime = (telemetry: Telemetry): Telemetry => ({
  ...telemetry,
  recordRun: (run: AgentRunTrace) => {
    const shift = Date.now() - run.finishedAt.getTime();
    const moved = (date: Date) => new Date(date.getTime() + shift);
    telemetry.recordRun({
      ...run,
      startedAt: moved(run.startedAt),
      finishedAt: moved(run.finishedAt),
      steps: run.steps.map((step) => ({ ...step, startedAt: moved(step.startedAt) })),
    });
  },
});
