import type { AgentLog, AgentRequest, AgentRunEnd, Clock, RunFinish, Telemetry } from '@eara/core';
import type { CheckedReply } from '../answer/citations.ts';
import type { Ledger } from '../answer/ledger.ts';
import { assessRun } from './metrics.ts';
import { stepLogs, type Trace } from './trace.ts';

interface RunRecord {
  runId: string;
  started: Date;
  request: AgentRequest;
  trace: Trace;
  ledger: Ledger;
}

function statusOf(finish: RunFinish, reply: CheckedReply | null): AgentRunEnd['status'] {
  if (finish === 'failed') return 'failed';
  if (reply === null) return 'no_reply';
  return reply.abstained ? 'abstained' : 'answered';
}

export async function recordRun(
  deps: { log: AgentLog; clock: Clock; model: { version: string }; telemetry?: Telemetry },
  { runId, started, request, trace, ledger }: RunRecord,
  finish: RunFinish,
  reply: CheckedReply | null,
): Promise<void> {
  const { scope, surface, origin, channelRef, question } = request;
  await deps.log.addSteps(scope, runId, stepLogs(trace));
  // Calendar answers stay live only, even when telemetry includes content.
  const sawCalendar = ledger.all().some((item) => item.type === 'calendar');
  const common = {
    status: statusOf(finish, reply),
    answer: sawCalendar ? null : (reply?.answer ?? null),
    finishedAt: deps.clock.now(),
    inputTokens: trace.inputTokens,
    outputTokens: trace.outputTokens,
    costUsd: trace.costUsd,
  };
  await deps.log.finishRun(scope, runId, {
    ...common,
    citations: reply?.citations ?? [],
    steps: trace.modelSteps,
    latencyMs: common.finishedAt.getTime() - started.getTime(),
  });
  if (!deps.telemetry) return;
  deps.telemetry.recordRun({
    ...common,
    ...assessRun(trace.steps, finish, reply?.rejected ?? 0),
    runId,
    workspaceId: scope.workspaceId,
    personId: scope.personId,
    surface,
    origin,
    channelRef,
    model: deps.model.version,
    finish,
    startedAt: started,
    question,
    citations: reply?.citations.length ?? 0,
    steps: trace.steps,
  });
}
