import { logModelCallToConsole, type ModelCallLogger } from '@eara/llm';
import { connectLangfuse, type LangfuseConnection } from '@eara/telemetry';
import type { WorkerEnv } from '../config/env.ts';

/** Where agent runs and model calls are watched; null until Langfuse's keys are set. */
export function connectTelemetry(env: WorkerEnv): LangfuseConnection | null {
  const {
    LANGFUSE_BASE_URL: baseUrl,
    LANGFUSE_PUBLIC_KEY: publicKey,
    LANGFUSE_SECRET_KEY: secretKey,
  } = env;
  if (!baseUrl || !publicKey || !secretKey) return null;
  return connectLangfuse({
    baseUrl,
    publicKey,
    secretKey,
    environment: env.TELEMETRY_ENVIRONMENT,
    content: env.TELEMETRY_CONTENT,
  });
}

/** Each model call goes to the log, and to Langfuse when it watches. */
export const logModelCalls =
  (watch: LangfuseConnection | null): ModelCallLogger =>
  (call) => {
    logModelCallToConsole(call);
    watch?.telemetry.recordModelCall(call);
  };
