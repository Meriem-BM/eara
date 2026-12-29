import { connectLangfuse } from './connection.ts';
import type { LangfuseConnection, TraceContent } from './types/connection.ts';

/** Langfuse's settings as an app reads them: all three keys, or none. */
export interface LangfuseEnv {
  LANGFUSE_BASE_URL?: string | undefined;
  LANGFUSE_PUBLIC_KEY?: string | undefined;
  LANGFUSE_SECRET_KEY?: string | undefined;
  TELEMETRY_ENVIRONMENT: string;
  TELEMETRY_CONTENT: TraceContent;
}

/** Where agent runs and model calls are watched. Null until Langfuse's keys are set. */
export function connectLangfuseFromEnv(env: LangfuseEnv): LangfuseConnection | null {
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
