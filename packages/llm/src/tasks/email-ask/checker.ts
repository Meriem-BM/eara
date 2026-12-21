import type { EmailAskChecker, EmailAskInput } from '@eara/core';
import { asData, asJson } from '@eara/guard';
import { z } from 'zod';
import { promptOf, type TaskOptions } from '../../runtime/task.ts';

/** `reason` first, to weigh before deciding. */
const EmailAskWire = z.object({ reason: z.string(), asks: z.boolean() });

export function createEmailAskChecker(options: TaskOptions): EmailAskChecker {
  const prompt = promptOf('email-ask', options, EmailAskWire, {
    retries: 1,
    reasoningEffort: 'none',
  });
  return {
    version: prompt.version,
    asks: async (input) => {
      const wire = await prompt.run(emailMessage(input));
      return wire.asks;
    },
  };
}

function emailMessage(input: EmailAskInput): string {
  return [
    `Assistant: ${asJson(input.assistantName)}`,
    '',
    asData('subject', input.subject),
    '',
    asData('text', input.text),
  ].join('\n');
}
