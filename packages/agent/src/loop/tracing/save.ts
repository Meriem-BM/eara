import type {
  AgentLog,
  AgentOutcome,
  AgentRequest,
  AgentRunEnd,
  Clock,
  RunFinish,
  Telemetry,
} from '@eara/core';
import { isUnkept } from '../../tools/citable.ts';
import type { CheckedReply } from '../answer/citations.ts';
import type { Evidence } from '../answer/evidence.ts';
import type { RunChecks } from '../state/types.ts';
import { wordless } from './memory.ts';
import { assessRun } from './metrics.ts';
import { stepLogs, type Trace } from './trace.ts';

// Saves how a run went, in our database and in telemetry.

interface RunRecord {
  runId: string;
  started: Date;
  request: AgentRequest;
  trace: Trace;
  evidence: Evidence;
  checks: RunChecks;
  /** The run's tools that change something. */
  actions: ReadonlySet<string>;
  /** The run forgot something, so its words must not be kept. */
  forgot: boolean;
}

interface RecordDeps {
  log: AgentLog;
  clock: Clock;
  model: { version: string };
  telemetry?: Pick<Telemetry, 'recordRun'>;
}

/**
 * Logs the steps and how the run ended, and sends it to telemetry. A failed run can be
 * logged again when it completes. Only the new steps are added then.
 */
export async function recordRun(
  deps: RecordDeps,
  { runId, started, request, trace, evidence, checks, actions, forgot }: RunRecord,
  { finish, outcome }: { finish: RunFinish; outcome: AgentOutcome | null },
  reply: CheckedReply | null,
): Promise<void> {
  const { scope, surface, origin, channelRef } = request;
  const citations = reply?.citations ?? [];

  // Once it read a calendar or GitHub, whatever the model wrote may quote it. None of that is
  // kept, even when telemetry includes text.
  const noWords = forgot || evidence.all().some(isUnkept);
  const steps = noWords ? wordless(trace.steps) : trace.steps;
  const ended = {
    status: statusOf(outcome),
    outcome,
    answer: noWords ? null : (reply?.answer ?? null),
    finishedAt: deps.clock.now(),
    inputTokens: trace.inputTokens,
    outputTokens: trace.outputTokens,
    costUsd: trace.costUsd,
  };

  await deps.log.addSteps(scope, runId, stepLogs(steps));
  await deps.log.finishRun(scope, runId, {
    ...ended,
    citations: forgot ? [] : citations,
    steps: trace.modelSteps,
    latencyMs: ended.finishedAt.getTime() - started.getTime(),
  });

  const { plan, metrics } = assessRun(trace.steps, finish, reply?.rejected ?? 0, actions, checks);
  deps.telemetry?.recordRun({
    ...ended,
    runId,
    workspaceId: scope.workspaceId,
    personId: scope.personId,
    surface,
    origin,
    channelRef,
    model: deps.model.version,
    startedAt: started,
    finish,
    question: forgot ? '' : request.question,
    citations: citations.length,
    steps,
    // The plan is in the model's words too.
    plan: noWords ? null : plan,
    metrics,
  });
}

function statusOf(outcome: AgentOutcome | null): AgentRunEnd['status'] {
  switch (outcome) {
    case null:
      return 'failed';
    case 'needs_approval':
      return 'waiting_for_approval';
    case 'needs_clarification':
    case 'escalated':
      return 'waiting_for_input';
    default:
      return 'completed';
  }
}
