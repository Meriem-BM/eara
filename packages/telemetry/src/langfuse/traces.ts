import type { AgentRunTrace, TracedModelStep, TracedStateStep, TracedToolStep } from '@eara/core';
import {
  LangfuseOtelSpanAttributes as Key,
  type LangfuseAgent,
  type LangfuseObservation,
  startObservation,
} from '@langfuse/tracing';
import type { Attributes, SpanContext } from '@opentelemetry/api';
import { usageOf } from './usage.ts';

// A run as one Langfuse trace: the agent at its root, a generation per model step and a
// span per tool, each carrying words only when the settings keep them.

const SAMPLED = 1;
// A run's trace hangs off this parent, which is never sent: Langfuse shows the run as the root.
const DETACHED_PARENT = '0000000000000001';

/** A run's trace id: its run id without dashes, so each is found from the other. */
export const traceIdOf = (runId: string): string => runId.replaceAll('-', '');

export type Words = <T>(value: T) => T | undefined;

// What the whole trace is about, set on each of its observations. (The SDK's
// propagateAttributes would need a global context manager to do the same.)
export interface TraceFields {
  name: string;
  tags: string[];
  /** Also a tag, which is what the dashboard can be filtered by. */
  workspaceId?: string;
  userId?: string;
  sessionId?: string;
  metadata?: Record<string, string>;
}

export const traceAttributes = ({ workspaceId, ...fields }: TraceFields): Attributes => ({
  [Key.TRACE_NAME]: fields.name,
  [Key.TRACE_TAGS]: [
    ...fields.tags,
    ...(workspaceId === undefined ? [] : [`company:${workspaceId}`]),
  ],
  ...(fields.userId === undefined ? {} : { [Key.TRACE_USER_ID]: fields.userId }),
  ...(fields.sessionId === undefined ? {} : { [Key.TRACE_SESSION_ID]: fields.sessionId }),
  ...Object.fromEntries(
    Object.entries({
      ...(workspaceId === undefined ? {} : { workspaceId }),
      ...fields.metadata,
    }).map(([key, value]) => [`${Key.TRACE_METADATA}.${key}`, value]),
  ),
});

export function recordRun(run: AgentRunTrace, words: Words): void {
  const traceId = traceIdOf(run.runId);
  const inTrace = traceAttributes({
    name: `agent: ${run.origin}`,
    tags: [run.origin, run.surface, run.outcome ?? run.status],
    userId: run.personId,
    sessionId: run.channelRef ?? `${run.origin}:${run.runId}`,
    workspaceId: run.workspaceId,
    metadata: { runId: run.runId },
  });
  const root = startObservation(
    'agent run',
    {
      input: words(run.question),
      output: words(run.answer),
      version: run.model,
      metadata: {
        status: run.status,
        outcome: run.outcome,
        surface: run.surface,
        origin: run.origin,
        citations: run.citations,
        modelSteps: run.steps.filter((step) => step.kind === 'model').length,
        inputTokens: run.inputTokens,
        outputTokens: run.outputTokens,
        costUsd: run.costUsd,
        finish: run.finish,
        // The tools and finish it planned are no one's words; its goal and reasons are.
        plannedFinish: run.plan?.finish ?? null,
        plannedTools: run.plan?.steps.map((step) => step.tool) ?? [],
        plan: words(run.plan),
      },
      ...(run.status === 'failed' ? { level: 'ERROR' as const } : {}),
    },
    {
      asType: 'agent',
      startTime: run.startedAt,
      parentSpanContext: { traceId, spanId: DETACHED_PARENT, traceFlags: SAMPLED },
    },
  );
  root.otelSpan.setAttributes(inTrace);
  let modelStep = 0;
  for (const step of run.steps) {
    if (step.kind === 'state') {
      // An event ends as it's made.
      recordTransition(root, step);
      continue;
    }
    if (step.kind === 'model') modelStep += 1;
    const child =
      step.kind === 'model'
        ? recordModelStep(root, step, modelStep, modelOf(run.model), words)
        : recordToolStep(root, step, words);
    child.otelSpan.setAttributes(inTrace);
    child.end(endOf(step));
  }
  root.end(run.finishedAt);
}

const under = (parent: LangfuseAgent): SpanContext => parent.otelSpan.spanContext();
const endOf = (step: { startedAt: Date; latencyMs: number }) =>
  new Date(step.startedAt.getTime() + step.latencyMs);

function recordModelStep(
  parent: LangfuseAgent,
  step: TracedModelStep,
  position: number,
  model: string,
  words: Words,
): LangfuseObservation {
  return startObservation(
    `model step ${position}`,
    {
      model,
      // Which tools it chose is never content; what it wrote into them is.
      output: step.calls.map((call) => ({ tool: call.name, input: words(call.input) })),
      usageDetails: usageOf(step),
      ...(step.costUsd === null ? {} : { costDetails: { total: step.costUsd } }),
    },
    { asType: 'generation', startTime: step.startedAt, parentSpanContext: under(parent) },
  );
}

function recordToolStep(
  parent: LangfuseAgent,
  step: TracedToolStep,
  words: Words,
): LangfuseObservation {
  return startObservation(
    step.tool,
    {
      input: words(step.input),
      output: words(step.output),
      metadata: {
        found: step.found,
        receipts: step.receiptIds.length,
        errorCode: step.errorCode,
        cached: step.cached,
      },
      ...(step.errorCode === null
        ? {}
        : { level: 'WARNING' as const, statusMessage: step.errorCode }),
    },
    { asType: 'tool', startTime: step.startedAt, parentSpanContext: under(parent) },
  );
}

function recordTransition(parent: LangfuseAgent, step: TracedStateStep): void {
  startObservation(
    `${step.from} → ${step.to}`,
    { metadata: { reason: step.reason } },
    { asType: 'event', startTime: step.startedAt, parentSpanContext: under(parent) },
  );
}

/** `agent@v1-3fa9c2/openai:gpt-x` → `gpt-x`: the name Langfuse prices by. */
const modelOf = (version: string): string => {
  const model = version.slice(version.indexOf('/') + 1);
  return model.slice(model.indexOf(':') + 1);
};
