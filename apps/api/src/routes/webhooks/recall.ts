import { leftMeeting, neverGotIn, transcriptReady } from '@eara/channels';
import { logInfo } from '@eara/config';
import { Hono } from 'hono';
import type { MeetingDeps } from '../../common/types/app.ts';
import { readSignedWebhook } from '../../validation/webhook.ts';

/**
 * Recall's webhook. Once a meeting's final transcript is ready, it is queued for the worker,
 * because Recall wants an answer within 15 seconds. It's queued once per bot, so a redelivery
 * changes nothing. A meeting Eara never got into is queued too, to say so.
 */
export function meetingWebhook(deps: MeetingDeps): Hono {
  return new Hono().post('/meetings/recall/webhook', async (c) => {
    const json = await readSignedWebhook(c, 'webhook', deps.webhookSecret, deps.clock);
    const missed = neverGotIn(json);
    if (missed !== null) {
      const { botId, meeting, reason } = missed;
      const scope = { workspaceId: meeting.workspace_id, personId: meeting.joiner_id };
      const payload = { botId, scope, title: meeting.title, reason };
      const queued = await deps.jobs.enqueue(
        { kind: 'meeting_missed', dedupeKey: botId, workspaceId: scope.workspaceId, payload },
        deps.clock.now(),
      );
      logInfo('meeting missed', { botId, reason, queued });
      return c.json({ ok: true });
    }

    // Either may never come, and the notes don't need the transcript. They are queued once.
    const ready = transcriptReady(json);
    const over = ready ?? leftMeeting(json);
    if (over !== null) await queueNotes(deps, over);
    if (ready === null) return c.json({ ok: true });

    const { botId, meeting } = ready;
    const payload = {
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

/** What people had noted in the meeting, which reaches them even if reading the transcript fails. */
async function queueNotes(
  { jobs, clock }: MeetingDeps,
  { botId, meeting }: NonNullable<ReturnType<typeof leftMeeting>>,
) {
  const now = clock.now();
  const scope = { workspaceId: meeting.workspace_id, personId: meeting.joiner_id };
  const payload = { botId, scope, title: meeting.title, endedAt: now.toISOString() };
  await jobs.enqueue(
    { kind: 'meeting_notes', dedupeKey: botId, workspaceId: scope.workspaceId, payload },
    now,
  );
}
