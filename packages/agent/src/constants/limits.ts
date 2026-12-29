import type { AgentSurface } from '@eara/core';
import type { Limits } from '@eara/runtime';

/**
 * People wait only a few seconds in a chat. An email can take longer, so it may look further. A
 * meeting goes on meanwhile, but an answer that comes too late is no use.
 */
export const LIMITS: Readonly<Record<AgentSurface, Limits>> = {
  chat: {
    maxSteps: 6,
    timeMs: 20_000,
    maxCallsPerStep: 4,
    maxToolCalls: 16,
    maxTokens: 100_000,
    maxCostUsd: 0.05,
    contextTokens: 24_000,
    resultChars: 12_000,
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
    contextTokens: 48_000,
    resultChars: 24_000,
    reserveMs: 20_000,
    stallSteps: 3,
    maxRetries: 6,
  },
  voice: {
    maxSteps: 6,
    timeMs: 20_000,
    maxCallsPerStep: 4,
    maxToolCalls: 16,
    maxTokens: 100_000,
    maxCostUsd: 0.05,
    contextTokens: 24_000,
    resultChars: 12_000,
    reserveMs: 5_000,
    stallSteps: 2,
    maxRetries: 3,
  },
};

/** Nobody types faster than this, so more is probably a script. */
export const QUESTIONS_PER_MINUTE = 10;
