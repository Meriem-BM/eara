import type { AgentSurface } from '@eara/core';

/**
 * How far one run may go on each surface. A chat waits a few seconds; an email can
 * wait longer, so it may look further. The last of it is kept for finishing, so a run
 * always ends with an answer or "I don't know", never cut off.
 */
export interface Limits {
  maxSteps: number;
  timeMs: number;
  maxCallsPerStep: number;
  /** Across the whole run, however many steps they came in. */
  maxToolCalls: number;
  /** Input and output tokens together, across every step. */
  maxTokens: number;
  maxCostUsd: number;
  /** The end of `timeMs` kept for the finishing step. */
  reserveMs: number;
  /** Steps in a row without progress before the run is told to change approach. */
  stallSteps: number;
  /** Reads tried again after a passing outage, across the whole run. */
  maxRetries: number;
}

export const LIMITS: Readonly<Record<AgentSurface, Limits>> = {
  chat: {
    maxSteps: 6,
    timeMs: 20_000,
    maxCallsPerStep: 4,
    maxToolCalls: 16,
    maxTokens: 100_000,
    maxCostUsd: 0.05,
    reserveMs: 5_000,
    stallSteps: 2,
    maxRetries: 3,
  },
  email: {
    maxSteps: 10,
    timeMs: 90_000,
    maxCallsPerStep: 4,
    maxToolCalls: 32,
    maxTokens: 200_000,
    maxCostUsd: 0.1,
    reserveMs: 20_000,
    stallSteps: 3,
    maxRetries: 6,
  },
};
