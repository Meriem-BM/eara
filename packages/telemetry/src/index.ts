// @eara/telemetry: where agent runs and model calls are watched from (Langfuse).

export {
  connectLangfuse,
  type LangfuseConnection,
  type LangfuseSettings,
  type TraceContent,
} from './langfuse/connection.ts';
export { connectLangfuseFromEnv, type LangfuseEnv } from './langfuse/from-env.ts';
export type { Score } from './langfuse/scores.ts';
