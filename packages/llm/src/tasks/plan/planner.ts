import type { QueryPlanner } from '@eara/core';
import type { LanguageModel } from 'ai';
import { callStructured } from '../../runtime/structured-call.ts';
import type { Telemetry } from '../../runtime/telemetry.ts';
import { taskVersion } from '../../runtime/version.ts';
import { PlanWire, toQueryPlan } from './schema.ts';

export interface PlannerOptions {
  model: LanguageModel;
  modelRef: string;
  prompt: string;
  promptVersion: number;
  timeoutMs: number;
  telemetry: Telemetry;
  /** Live voice: no thinking, no retries; a plan late enough to retry is too late to use. */
  live?: boolean;
}

export function createPlanner(options: PlannerOptions): QueryPlanner {
  return {
    version: taskVersion('plan', options.promptVersion, options.prompt, options.modelRef),
    plan: async (question, now) => {
      const wire = await callStructured({
        task: 'plan',
        model: options.model,
        modelRef: options.modelRef,
        system: options.prompt,
        userMessage: planningMessage(question, now),
        schema: PlanWire,
        timeoutMs: options.timeoutMs,
        telemetry: options.telemetry,
        ...(options.live === true ? { retries: 0, reasoningEffort: 'none' as const } : {}),
      });
      return toQueryPlan(wire, question);
    },
  };
}

/** The question is user text: delimited, and never in the system prompt. */
function planningMessage(question: string, now: Date): string {
  return [`Now: ${now.toISOString()}`, '', '<question>', question, '</question>'].join('\n');
}
