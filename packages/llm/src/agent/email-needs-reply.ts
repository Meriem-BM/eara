import type { EmailReplyChecker, EmailReplyInput } from '@eara/core';
import { asData, asJson } from '@eara/guard';
import { z } from 'zod';
import { defineTask, promptOf } from '../setup/task.ts';

const EmailReplyWire = z.object({ reason: z.string(), asks: z.boolean() });

/** Says if an email asks Eara something. If not, Eara stays out of the thread. */
export const emailReplyChecker = defineTask(
  {
    name: 'email-ask',
    timeoutMs: 10_000,
    retries: 1,
    reasoningEffort: 'none',
  },
  (task): EmailReplyChecker => {
    const prompt = promptOf(task, EmailReplyWire);

    return {
      version: prompt.version,
      needsReply: async (input) => (await prompt.run(emailMessage(input))).asks,
    };
  },
);

const emailMessage = (input: EmailReplyInput) =>
  [
    `Assistant: ${asJson(input.assistantName)}`,
    '',
    asData('subject', input.subject),
    '',
    asData('text', input.text),
  ].join('\n');
