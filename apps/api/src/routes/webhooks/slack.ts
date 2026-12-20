import { classifySlackEvent, slackSignatureValid } from '@eara/channels';
import { logInfo } from '@eara/config';
import { type Clock, EaraError, type JobQueue } from '@eara/core';
import { Hono } from 'hono';

/**
 * What Slack sends: the URL check, and messages where Eara is. Each message is queued
 * for the worker, which remembers and answers it; Slack's retries are queued once.
 */
export function slackWebhook(deps: { signingSecret: string; jobs: JobQueue; clock: Clock }): Hono {
  return new Hono().post('/channels/slack/events', async (c) => {
    const body = await c.req.text();
    const signed = slackSignatureValid(
      deps.signingSecret,
      {
        timestamp: c.req.header('x-slack-request-timestamp'),
        signature: c.req.header('x-slack-signature'),
        body,
      },
      deps.clock.now(),
    );
    if (!signed) throw new EaraError('unauthenticated', 'Unknown sender');
    const event = classifySlackEvent(parseJson(body));
    if (event.kind === 'challenge') return c.json({ challenge: event.challenge });
    if (event.kind === 'ignore') return c.json({ ok: true });
    const job =
      event.kind === 'message'
        ? { kind: 'slack_message' as const, payload: event.message }
        : { kind: 'reply_reaction' as const, payload: event.reaction };
    const queued = await deps.jobs.enqueue(
      { ...job, dedupeKey: event.eventId, workspaceId: null },
      deps.clock.now(),
    );
    logInfo(event.kind === 'message' ? 'slack message' : 'slack reaction', { queued });
    return c.json({ ok: true });
  });
}

function parseJson(body: string): unknown {
  try {
    return JSON.parse(body);
  } catch {
    return null;
  }
}
