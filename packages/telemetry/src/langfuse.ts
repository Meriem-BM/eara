import type {
  AgentRunTrace,
  ModelCallTrace,
  Telemetry,
  TracedModelStep,
  TracedToolStep,
} from '@eara/core';
import { LangfuseClient } from '@langfuse/client';
import { LangfuseSpanProcessor } from '@langfuse/otel';
import {
  LangfuseOtelSpanAttributes as Key,
  type LangfuseAgent,
  type LangfuseObservation,
  setLangfuseTracerProvider,
  startObservation,
} from '@langfuse/tracing';
import type { Attributes, SpanContext } from '@opentelemetry/api';
import { BasicTracerProvider, type SpanExporter } from '@opentelemetry/sdk-trace-base';

/** Whether traces carry words (questions, answers, what tools read) or only ids, counts and times. */
export type TraceContent = 'full' | 'metadata';

export interface LangfuseSettings {
  publicKey: string;
  secretKey: string;
  baseUrl: string;
  /** Lowercase: `dev`, `eval`, `production`. */
  environment: string;
  content: TraceContent;
}

/** A number Langfuse keeps on a trace, charted and filtered by name. */
export interface Score {
  /** Given, a later score with the same id replaces it. */
  id?: string;
  traceId: string;
  name: string;
  /** BOOLEAN is 1 or 0. */
  value: number | string;
  dataType: 'NUMERIC' | 'BOOLEAN' | 'CATEGORICAL';
}

export interface LangfuseConnection {
  telemetry: Telemetry;
  /** A score from outside the run, on its trace: an eval's checks and judges. */
  score(score: Score): void;
  /** Sends what is queued now. */
  flush(): Promise<void>;
  /** Sends what is queued and stops; a short-lived command calls it before exiting. */
  shutdown(): Promise<void>;
}

const SAMPLED = 1;
// A run's trace hangs off this parent, which is never sent: Langfuse shows the run as the root.
const DETACHED_PARENT = '0000000000000001';
// An agent's own model calls are traced as its run's steps.
const IN_RUNS = 'agent';

/**
 * Sends runs and model calls to Langfuse, in the background. A run's trace id is its
 * run id without dashes, so a trace and its `agent_runs` row are found from each other.
 */
export function connectLangfuse(
  settings: LangfuseSettings,
  options: { exporter?: SpanExporter; sendScore?: (score: Score) => void } = {},
): LangfuseConnection {
  const processor = new LangfuseSpanProcessor({
    publicKey: settings.publicKey,
    secretKey: settings.secretKey,
    baseUrl: settings.baseUrl,
    environment: settings.environment,
    ...(options.exporter === undefined ? {} : { exporter: options.exporter }),
  });
  const provider = new BasicTracerProvider({ spanProcessors: [processor] });
  setLangfuseTracerProvider(provider);
  const client =
    options.sendScore === undefined
      ? new LangfuseClient({
          publicKey: settings.publicKey,
          secretKey: settings.secretKey,
          baseUrl: settings.baseUrl,
        })
      : null;
  const sendScore =
    options.sendScore ??
    ((score: Score) => client?.score.create({ ...score, environment: settings.environment }));
  const words = <T>(value: T): T | undefined => (settings.content === 'full' ? value : undefined);
  // The client's flush() hands back a batch already on its way and leaves what queued
  // behind it for a timer: a second flush, once that batch is sent, sends the rest.
  const flushScores = async () => {
    await client?.score.flush();
    await client?.score.flush();
  };

  return {
    telemetry: {
      recordRun: (run) => {
        recordRun(run, words);
        for (const score of scoresOf(run)) sendScore(score);
      },
      recordModelCall,
      // A changed mind replaces the earlier reaction rather than adding a second one.
      recordFeedback: ({ runId, helpful }) => {
        const traceId = runId.replaceAll('-', '');
        sendScore({
          id: `feedback-${traceId}`,
          traceId,
          name: 'user_feedback',
          value: helpful ? 1 : 0,
          dataType: 'BOOLEAN',
        });
      },
    },
    score: sendScore,
    flush: async () => {
      await Promise.all([provider.forceFlush(), flushScores()]);
    },
    shutdown: async () => {
      await Promise.all([provider.shutdown(), flushScores()]);
    },
  };
}

type Words = <T>(value: T) => T | undefined;

// What the whole trace is about, set on each of its observations. (The SDK's
// propagateAttributes would need a global context manager to do the same.)
interface TraceFields {
  name: string;
  tags: string[];
  userId?: string;
  sessionId?: string;
  metadata?: Record<string, string>;
}

const traceAttributes = (fields: TraceFields): Attributes => ({
  [Key.TRACE_NAME]: fields.name,
  [Key.TRACE_TAGS]: fields.tags,
  ...(fields.userId === undefined ? {} : { [Key.TRACE_USER_ID]: fields.userId }),
  ...(fields.sessionId === undefined ? {} : { [Key.TRACE_SESSION_ID]: fields.sessionId }),
  ...Object.fromEntries(
    Object.entries(fields.metadata ?? {}).map(([key, value]) => [
      `${Key.TRACE_METADATA}.${key}`,
      value,
    ]),
  ),
});

function recordRun(run: AgentRunTrace, words: Words): void {
  const traceId = run.runId.replaceAll('-', '');
  const inTrace = traceAttributes({
    name: `agent: ${run.origin}`,
    tags: [run.origin, run.surface, run.status],
    userId: run.personId,
    sessionId: run.channelRef ?? `${run.origin}:${run.runId}`,
    metadata: { workspaceId: run.workspaceId, runId: run.runId },
  });
  const root = startObservation(
    'agent run',
    {
      input: words(run.question),
      output: words(run.answer),
      version: run.model,
      metadata: {
        status: run.status,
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
      usageDetails: { input: step.inputTokens, output: step.outputTokens },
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
      metadata: { receipts: step.receiptIds.length, errorCode: step.errorCode },
      ...(step.errorCode === null
        ? {}
        : { level: 'WARNING' as const, statusMessage: step.errorCode }),
    },
    { asType: 'tool', startTime: step.startedAt, parentSpanContext: under(parent) },
  );
}

function recordModelCall(call: ModelCallTrace): void {
  if (call.task === IN_RUNS) return;
  const finishedAt = new Date();
  const name = `model call: ${call.task}`;
  const generation = startObservation(
    name,
    {
      model: call.model,
      usageDetails: {
        input: call.inputTokens,
        output: call.outputTokens,
        cached_input: call.cachedInputTokens,
      },
      ...(call.costUsd === undefined ? {} : { costDetails: { total: call.costUsd } }),
    },
    { asType: 'generation', startTime: new Date(finishedAt.getTime() - call.latencyMs) },
  );
  generation.otelSpan.setAttributes(traceAttributes({ name, tags: [call.task] }));
  generation.end(finishedAt);
}

/** `agent@v1-3fa9c2/openai:gpt-x` → `gpt-x`: the name Langfuse prices by. */
const modelOf = (version: string): string => {
  const model = version.slice(version.indexOf('/') + 1);
  return model.slice(model.indexOf(':') + 1);
};

/** A run's metrics as scores on its trace: each charted over time, per channel, per model. */
function scoresOf(run: AgentRunTrace): Score[] {
  const traceId = run.runId.replaceAll('-', '');
  const { metrics } = run;
  const numbers: Record<string, number | null> = {
    plan_adherence: metrics.planAdherence,
    replans: metrics.replans,
    unplanned_lookups: metrics.unplannedLookups,
    model_steps: metrics.modelSteps,
    lookups: metrics.lookups,
    empty_lookups: metrics.emptyLookups,
    repeated_lookups: metrics.repeatedLookups,
    refused_calls: metrics.refusedCalls,
    tool_errors: metrics.toolErrors,
    lookup_ms: metrics.lookupMs,
    citations_dropped: metrics.citationsDropped,
  };
  const flags: Record<string, boolean | null> = {
    planned: metrics.planned,
    finished_as_planned: metrics.finishedAsPlanned,
  };
  return [
    { traceId, name: 'finish', value: run.finish, dataType: 'CATEGORICAL' },
    ...Object.entries(flags).flatMap(([name, flag]): Score[] =>
      flag === null ? [] : [{ traceId, name, value: flag ? 1 : 0, dataType: 'BOOLEAN' }],
    ),
    ...Object.entries(numbers).flatMap(([name, value]): Score[] =>
      value === null ? [] : [{ traceId, name, value, dataType: 'NUMERIC' }],
    ),
  ];
}
