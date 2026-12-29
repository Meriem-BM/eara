// @eara/telemetry: where agent runs and model calls are watched from (Langfuse).

export { connectLangfuse } from './langfuse/connection.ts';
export { connectLangfuseFromEnv, type LangfuseEnv } from './langfuse/from-env.ts';
export type {
  LangfuseConnection,
  LangfuseSettings,
  TraceContent,
} from './langfuse/types/connection.ts';
export type { Score } from './langfuse/types/traces.ts';
