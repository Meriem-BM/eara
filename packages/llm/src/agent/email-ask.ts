import type { EmailAskChecker, EmailAskInput } from '@eara/core';
import { asData, asJson } from '@eara/guard';
import { z } from 'zod';
import { promptOf, type TaskOptions } from '../setup/task.ts';

const EmailAskWire = z.object({ reason: z.string(), asks: z.boolean() });

/** Says if an email asks Eara something. If not, she stays out of the thread. */
export function createEmailAskChecker(options: TaskOptions): EmailAskChecker {
  const prompt = promptOf('email-ask', options, EmailAskWire, {
    retries: 1,
    reasoningEffort: 'none',
  });

  return {
    version: prompt.version,
    asks: async (input) => (await prompt.run(emailMessage(input))).asks,
  };
}

const emailMessage = (input: EmailAskInput) =>
  [
    `Assistant: ${asJson(input.assistantName)}`,
    '',
    asData('subject', input.subject),
    '',
    asData('text', input.text),
  ].join('\n');
