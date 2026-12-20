import type {
  AgentLog,
  AgentOutcome,
  AgentRequest,
  AgentRunEnd,
  Clock,
  RunFinish,
  Telemetry,
} from '@eara/core';
import type { CheckedReply } from '../answer/citations.ts';
import type { Ledger } from '../answer/ledger.ts';
import type { RunChecks } from '../state/run-state.ts';
import { assessRun } from './metrics.ts';
import { stepLogs, type Trace } from './trace.ts';

interface RunRecord {
  /** The run's tools that change something. */
  actions: ReadonlySet<string>;
  runId: string;
  started: Date;
  request: AgentRequest;
  trace: Trace;
  ledger: Ledger;
  checks: RunChecks;
}

const endOf = (outcome: AgentOutcome | null): Pick<AgentRunEnd, 'status' | 'outcome'> => {
  if (outcome === null) return { status: 'failed', outcome: null };
  if (outcome === 'needs_approval') return { status: 'waiting_for_approval', outcome };
  const waits = outcome === 'escalated' || outcome === 'needs_clarification';
  return { status: waits ? 'waiting_for_input' : 'completed', outcome };
};

/**
 * Logs the run's steps and how it ended, and hands it to telemetry. A failed run keeps
 * its saved state; logging it again once it completes adds only the steps since.
 */
export async function recordRun(
  deps: { log: AgentLog; clock: Clock; model: { version: string }; telemetry?: Telemetry },
  { actions, runId, started, request, trace, ledger, checks }: RunRecord,
  { finish, outcome }: { finish: RunFinish; outcome: AgentOutcome | null },
  reply: CheckedReply | null,
): Promise<void> {
  const { scope, surface, origin, channelRef, question } = request;
  await deps.log.addSteps(scope, runId, stepLogs(trace));
  // Calendar answers stay live only, even when telemetry includes content.
  const sawCalendar = ledger.all().some((item) => item.type === 'calendar');
  const end = endOf(outcome);
  const common = {
    status: end.status,
    answer: sawCalendar ? null : (reply?.answer ?? null),
    finishedAt: deps.clock.now(),
    inputTokens: trace.inputTokens,
    outputTokens: trace.outputTokens,
    costUsd: trace.costUsd,
  };
  await deps.log.finishRun(scope, runId, {
    ...common,
    outcome: end.outcome,
    citations: reply?.citations ?? [],
    steps: trace.modelSteps,
    latencyMs: common.finishedAt.getTime() - started.getTime(),
  });
  if (!deps.telemetry) return;
  deps.telemetry.recordRun({
    ...common,
    ...assessRun(trace.steps, finish, reply?.rejected ?? 0, actions, checks),
    runId,
    workspaceId: scope.workspaceId,
    personId: scope.personId,
    surface,
    origin,
    channelRef,
    model: deps.model.version,
    outcome: end.outcome,
    finish,
    startedAt: started,
    question,
    citations: reply?.citations.length ?? 0,
    steps: trace.steps,
  });
}
