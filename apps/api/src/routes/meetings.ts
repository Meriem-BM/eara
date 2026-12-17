import { type RecallClient, signMeetingSession, transcriptReady } from '@eara/channels';
import type { AssistantStore, Clock, JobQueue, MeetingTranscriptJob } from '@eara/core';
import { Hono } from 'hono';
import { z } from 'zod';
import type { ScopeEnv } from '../auth/scope.ts';
import { logInfo } from '../common/log.ts';
import { parseJsonBody } from '../validation/body.ts';
import { readSignedWebhook } from '../validation/webhook.ts';

export interface MeetingDeps {
  recall: RecallClient;
  webhookSecret: string;
  /** Signs the session the bot carries to the voice worker. */
  sessionSecret: string;
  /** The voice worker's public https and wss base URLs. */
  voice: { pageUrl: string; realtimeUrl: string };
  clock: Clock;
  /** Where finished meetings are queued, for the worker to ingest. */
  jobs: JobQueue;
  /** The bot joins under the assistant's name. */
  assistants: AssistantStore;
}

const JoinBody = z.object({
  meetingUrl: z.url({ protocol: /^https$/ }),
  title: z.string().trim().min(1).max(200),
  seriesKey: z.string().trim().min(1).max(200).optional(),
});

/** POST /meetings/join: Eara joins, in the name of the member who asked. */
export function meetingRoutes(deps: MeetingDeps): Hono<ScopeEnv> {
  return new Hono<ScopeEnv>().post('/meetings/join', async (c) => {
    const body = await parseJsonBody(c, JoinBody);
    const scope = c.get('scope');
    const now = deps.clock.now();
    const session = signMeetingSession(
      {
        workspaceId: scope.workspaceId,
        joinerId: scope.personId,
        title: body.title,
        seriesKey: body.seriesKey ?? null,
      },
      deps.sessionSecret,
      now,
    );
    const { botId } = await deps.recall.createBot({
      meetingUrl: body.meetingUrl,
      botName: (await deps.assistants.get(scope)).name,
      outputMediaUrl: `${deps.voice.pageUrl}?session=${session}`,
      realtimeUrl: `${deps.voice.realtimeUrl}?session=${session}`,
      metadata: {
        workspace_id: scope.workspaceId,
        joiner_id: scope.personId,
        title: body.title,
        ...(body.seriesKey === undefined ? {} : { series_key: body.seriesKey }),
        started_at: now.toISOString(),
      },
    });
    logInfo('meeting joined', { botId });
    return c.json({ botId });
  });
}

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
