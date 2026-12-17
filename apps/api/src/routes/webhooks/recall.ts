import { transcriptReady } from '@eara/channels';
import type { MeetingTranscriptJob } from '@eara/core';
import { Hono } from 'hono';
import { logInfo } from '../../common/log.ts';
import { readSignedWebhook } from '../../validation/webhook.ts';
import type { MeetingDeps } from '../meetings/meetings.ts';

/**
 * Recall's webhook: once a meeting's final transcript is ready, it is queued for the
 * worker, which ingests it whole in the joiner's scope. Recall wants an answer within
 * 15 seconds and ingesting calls models; queued once per bot, a redelivery changes
 * nothing.
 */
export function meetingWebhook(deps: MeetingDeps): Hono {
  return new Hono().post('/meetings/recall/webhook', async (c) => {
    const json = await readSignedWebhook(c, 'webhook', deps.webhookSecret, deps.clock);
    const ready = transcriptReady(json);
    if (ready === null) return c.json({ ok: true });

    const { botId, meeting } = ready;
    const payload: MeetingTranscriptJob = {
      botId,
      scope: { workspaceId: meeting.workspace_id, personId: meeting.joiner_id },
      title: meeting.title,
      startedAt: meeting.started_at,
      seriesKey: meeting.series_key ?? null,
    };
    const queued = await deps.jobs.enqueue(
      { kind: 'meeting_transcript', dedupeKey: botId, workspaceId: meeting.workspace_id, payload },
      deps.clock.now(),
    );
    logInfo('meeting finished', { botId, queued });
    return c.json({ ok: true });
  });
}
