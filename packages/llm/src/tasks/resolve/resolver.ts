import type { ResolveInput, Resolver } from '@eara/core';
import type { LanguageModel } from 'ai';
import { callStructured } from '../../runtime/structured-call.ts';
import type { Telemetry } from '../../runtime/telemetry.ts';
import { taskVersion } from '../../runtime/version.ts';
import { ResolveWire, toResolveOutput } from './schema.ts';

export interface ResolverOptions {
  model: LanguageModel;
  modelRef: string;
  prompt: string;
  promptVersion: number;
  timeoutMs: number;
  telemetry: Telemetry;
}

export function createResolver(options: ResolverOptions): Resolver {
  return {
    version: taskVersion('resolve', options.promptVersion, options.prompt, options.modelRef),
    classify: async (input) => {
      const wire = await callStructured({
        task: 'resolve',
        model: options.model,
        modelRef: options.modelRef,
        system: options.prompt,
        userMessage: resolutionMessage(input),
        schema: ResolveWire,
        timeoutMs: options.timeoutMs,
        telemetry: options.telemetry,
      });
      return toResolveOutput(
        wire,
        input.existing.map((record) => record.id),
      );
    },
  };
}

/**
 * Only what the decision needs: no ids, audiences or other internals. Compact JSON,
 * since indentation is paid for on every call.
 */
function resolutionMessage(input: ResolveInput): string {
  const candidate = {
    kind: input.candidate.kind,
    content: input.candidate.content,
    quote: input.candidate.quote,
    speaker: input.candidate.speaker,
    validFrom: input.candidate.validFrom ?? null,
  };
  const existing = input.existing.map((record, index) => ({
    record: index + 1,
    kind: record.kind,
    content: record.content,
    validFrom: record.validFrom.toISOString(),
    commitmentState: record.commitmentState,
  }));
  return [
    '<candidate>',
    JSON.stringify(candidate),
    '</candidate>',
    '',
    '<existing_records>',
    JSON.stringify(existing),
    '</existing_records>',
  ].join('\n');
}
