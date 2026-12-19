import type { ModelCallTrace } from '@eara/core';
import { startObservation } from '@langfuse/tracing';
import { traceAttributes } from './traces.ts';

// An agent's own model calls are traced as its run's steps.
const IN_RUNS = 'agent';

/** A model call outside an agent run (extracting, resolving, judging), as its own trace. */
export function recordModelCall(call: ModelCallTrace): void {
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
