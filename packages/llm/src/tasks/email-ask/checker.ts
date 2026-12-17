import type { EmailAskChecker, EmailAskInput } from '@eara/core';
import type { LanguageModel } from 'ai';
import { z } from 'zod';
import { callStructured } from '../../runtime/structured-call.ts';
import type { Telemetry } from '../../runtime/telemetry.ts';
import { taskVersion } from '../../runtime/version.ts';

export interface EmailAskCheckerOptions {
  model: LanguageModel;
  modelRef: string;
  prompt: string;
  promptVersion: number;
  timeoutMs: number;
  telemetry: Telemetry;
}

/** `reason` first, to weigh before deciding. */
const EmailAskWire = z.object({ reason: z.string(), asks: z.boolean() });

export function createEmailAskChecker(options: EmailAskCheckerOptions): EmailAskChecker {
  return {
    version: taskVersion('email-ask', options.promptVersion, options.prompt, options.modelRef),
    asks: async (input) => {
      const wire = await callStructured({
        task: 'email-ask',
        model: options.model,
        modelRef: options.modelRef,
        system: options.prompt,
        userMessage: emailMessage(input),
        schema: EmailAskWire,
        timeoutMs: options.timeoutMs,
        retries: 1,
        reasoningEffort: 'none',
        telemetry: options.telemetry,
      });
      return wire.asks;
    },
  };
}

function emailMessage(input: EmailAskInput): string {
  return [
    `Assistant: ${JSON.stringify(input.assistantName)}`,
    '',
    '<subject>',
    JSON.stringify(input.subject),
    '</subject>',
    '',
    '<text>',
    JSON.stringify(input.text),
    '</text>',
  ].join('\n');
}
