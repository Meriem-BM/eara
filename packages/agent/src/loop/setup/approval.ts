import type { AgentReply, AgentRequest } from '@eara/core';
import { createDeadline } from '@eara/runtime';
import { LIMITS } from '../../constants/limits.ts';
import { confirmPeopleTool } from '../../tools/meeting/confirm.ts';
import type { Tool, ToolContext } from '../../tools/types/tool.ts';
import { settleLate, settlePaused } from '../actions/settle.ts';
import type { AgentDeps } from '../deps.ts';
import { mayBeDecision } from '../intent/read.ts';
import type { Settled } from '../types/actions.ts';
import type { Paused } from '../types/paused.ts';
import { contextFor, toolsetOf } from './context.ts';

// Answers a yes or no straight away when no run can continue with it.

/**
 * Settles a yes or no in fixed words when the paused run can't continue, or when the answer
 * is late. Returns null when the message should be handled by a run.
 */
export async function settleApproval(
  deps: AgentDeps,
  request: AgentRequest,
  paused: Paused | null,
): Promise<AgentReply | null> {
  if (!mayNeedSettling(deps, request, paused)) return null;
  const startedAt = deps.clock.now();
  const deadline = createDeadline(deps.clock, LIMITS[request.surface], request.signal);
  try {
    const ctx = contextFor(deps, request, {
      asker: await deps.reader.member(request.scope),
      now: startedAt,
      words: paused === null ? [request.question] : [paused.question, request.question],
      resolve: () => undefined,
      found: () => [],
      signal: deadline.signalFor(false),
    });
    const settledRun = await settle(deps, ctx, request, paused);
    if (settledRun === null) return null;

    const { runId, settled } = settledRun;
    return {
      runId,
      latencyMs: deps.clock.now().getTime() - startedAt.getTime(),
      answer: settled.answer,
      abstained: false,
      citations: [],
      outcome: settled.outcome,
    };
  } finally {
    deadline.dispose();
  }
}

/** A quick check, so most messages skip the work here. */
function mayNeedSettling(deps: AgentDeps, request: AgentRequest, paused: Paused | null): boolean {
  if (paused !== null) return paused.kind === 'approval';
  // A late answer can only be a yes or no.
  return request.channelRef !== null && mayBeDecision(deps.replies, request.question);
}

async function settle(
  deps: AgentDeps,
  ctx: ToolContext,
  request: AgentRequest,
  paused: Paused | null,
): Promise<{ runId: string; settled: Settled } | null> {
  const { channelRef, question } = request;
  const tools = new Map<string, Tool>(toolsetOf(deps, request).byName);
  tools.set(confirmPeopleTool.name, confirmPeopleTool);
  if (paused !== null) {
    const run = { runId: paused.id, unsaved: paused.state === null };
    const settled = await settlePaused(deps, ctx, tools, run, question);
    return settled && { runId: paused.id, settled };
  }
  return channelRef === null ? null : settleLate(deps, ctx, tools, channelRef, question);
}
