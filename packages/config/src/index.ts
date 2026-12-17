// @eara/config: what every app needs to start and to say what it does. How settings are
// read, the settings of each outside service, and the log.

export { allOrNone, type EnvSource, readEnv } from './env.ts';
export { type LogFields, logError, logInfo } from './log.ts';
export * as services from './services.ts';
