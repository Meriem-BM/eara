import type { ModelCallTrace, ModelFailureTrace } from '@eara/core';
import { type LangfuseGenerationAttributes, startObservation } from '@langfuse/tracing';
import { traceAttributes } from './traces.ts';
import { usageOf } from './usage.ts';
import { runningWithin } from './within.ts';

// An agent's own model calls are traced as its run's steps.
const IN_RUNS = 'agent';

/** A model call outside an agent run: inside the memory save it was for, or as its own trace. */
export function recordModelCall(call: ModelCallTrace): void {
  if (call.task === IN_RUNS) return;
  const finishedAt = new Date();
  record(call.task, {
    name: `model call: ${call.task}`,
    startedAt: new Date(finishedAt.getTime() - call.latencyMs),
    finishedAt,
    attributes: {
      model: call.model,
      usageDetails: usageOf(call),
      ...(call.costUsd === undefined ? {} : { costDetails: { total: call.costUsd } }),
    },
  });
}

/**
 * A model call that failed. The agent's too, because its run doesn't say why. The reason is in
 * the name, which is what a chart can group by.
 */
export function recordModelFailure({ task, model, reason }: ModelFailureTrace): void {
  const now = new Date();
  record(task, {
    name: `failed model call: ${reason}`,
    startedAt: now,
    finishedAt: now,
    attributes: { model, level: 'ERROR', statusMessage: reason, metadata: { task } },
  });
}

interface Generation {
  name: string;
  startedAt: Date;
  finishedAt: Date;
  attributes: LangfuseGenerationAttributes;
}

function record(task: string, { name, startedAt, finishedAt, attributes }: Generation): void {
  const { parent, trace } = runningWithin() ?? {};
  const generation = startObservation(name, attributes, {
    asType: 'generation',
    startTime: startedAt,
    ...(parent === undefined ? {} : { parentSpanContext: parent }),
  });
  generation.otelSpan.setAttributes(traceAttributes({ name, tags: [task], ...trace }));
  generation.end(finishedAt);
}
