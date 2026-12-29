import type { Scope } from '@eara/core';
import type { createPgAgentLog } from '@eara/storage';
import type { EarlierTurn } from '../types/wiring.ts';

/** Saves a turn in the run log, as if the agent had answered it then. */
export async function recordTurn(
  log: ReturnType<typeof createPgAgentLog>,
  scope: Scope,
  { question, answer, origin, channelRef, at }: EarlierTurn,
): Promise<void> {
  const id = crypto.randomUUID();
  await log.startRun(scope, {
    id,
    surface: 'chat',
    origin,
    channelRef,
    question,
    model: 'eval:earlier-turn',
    createdAt: at,
    requestKey: null,
  });
  await log.finishRun(scope, id, {
    status: 'completed',
    outcome: 'answered',
    answer,
    citations: [],
    steps: 0,
    inputTokens: 0,
    outputTokens: 0,
    costUsd: null,
    latencyMs: 0,
    finishedAt: at,
  });
}
