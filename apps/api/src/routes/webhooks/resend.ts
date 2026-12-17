import { receivedEmailId } from '@eara/channels';
import type { Clock, JobQueue } from '@eara/core';
import { Hono } from 'hono';
import { logInfo } from '../../common/log.ts';
import { readSignedWebhook } from '../../validation/webhook.ts';

export interface AssistantMailDeps {
  /** Resend's signing secret for this webhook ("whsec_…"). */
  webhookSecret: string;
}

/**
 * Mail to an assistant's own address, announced by Resend with only its id. The
 * email is queued for the worker, which reads, remembers and answers it; the same
 * email delivered again is queued once.
 */
export function assistantMailWebhook(
  deps: AssistantMailDeps,
  context: { jobs: JobQueue; clock: Clock },
): Hono {
  return new Hono().post('/channels/resend/webhook', async (c) => {
    const json = await readSignedWebhook(c, 'svix', deps.webhookSecret, context.clock);
    const emailId = receivedEmailId(json);
    if (emailId === null) return c.json({ ok: true });
    const queued = await context.jobs.enqueue(
      { kind: 'assistant_email', dedupeKey: emailId, workspaceId: null, payload: { emailId } },
      context.clock.now(),
    );
    logInfo('assistant mail received', { queued });
    return c.json({ ok: true });
  });
}
