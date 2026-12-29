import type { Clock, HealthStore } from '@eara/core';

export type ProblemKind =
  'jobs' | 'messages' | 'models' | 'cost' | 'failing' | 'slow' | 'unhelpful';

export interface Problem {
  kind: ProblemKind;
  text: string;
}

export interface WatchDeps {
  health: HealthStore;
  /** Tells the person who runs Eara. Any channel will do. */
  send: (text: string) => Promise<void>;
  /** A day's model cost worth an alert. */
  dailyCostUsd: number;
  clock: Clock;
}
