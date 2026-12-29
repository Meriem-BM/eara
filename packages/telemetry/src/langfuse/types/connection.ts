import type { Telemetry } from '@eara/core';
import type { Score } from './traces.ts';

/** Whether traces carry words (questions, answers, what tools read) or only ids, counts and times. */
export type TraceContent = 'full' | 'metadata';

export interface LangfuseSettings {
  publicKey: string;
  secretKey: string;
  baseUrl: string;
  /** Lowercase: `dev`, `eval`, `production`. */
  environment: string;
  content: TraceContent;
}

export interface LangfuseConnection {
  telemetry: Telemetry;
  /** A score from outside the run, on its trace: an eval's checks and judges. */
  score(score: Score): void;
  /** Sends what is queued now. */
  flush(): Promise<void>;
  /** Sends what is queued and stops. A short-lived command calls it before exiting. */
  shutdown(): Promise<void>;
}
