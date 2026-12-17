import type { AgentSurface } from '@eara/core';

/**
 * How far one run may go on each surface. A chat waits a few seconds; an email can
 * wait longer, so it may look further. The last step may only answer, so a run
 * always ends with an answer or "I don't know", never cut off.
 */
export interface Limits {
  maxSteps: number;
  timeMs: number;
  maxCallsPerStep: number;
}

export const LIMITS: Readonly<Record<AgentSurface, Limits>> = {
  chat: { maxSteps: 6, timeMs: 20_000, maxCallsPerStep: 4 },
  email: { maxSteps: 10, timeMs: 90_000, maxCallsPerStep: 4 },
};
