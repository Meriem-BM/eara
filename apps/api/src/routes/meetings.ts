import {
  type RecallClient,
  signMeetingSession,
  toTranscriptInput,
  transcriptReady,
  verifyRecallWebhook,
} from '@eara/channels';
import { type Clock, EaraError } from '@eara/core';
import type { MemoryWriter } from '@eara/memory';
import { Hono } from 'hono';
import { z } from 'zod';
import type { ScopeEnv } from '../auth/scope.ts';
import { logInfo } from '../common/log.ts';
import { parseJsonBody } from '../validation/body.ts';

export interface MeetingDeps {
  recall: RecallClient;
  webhookSecret: string;
  /** Signs the session the bot carries to the voice worker. */
  sessionSecret: string;
  /** The voice worker's public https and wss base URLs. */
  voice: { pageUrl: string; realtimeUrl: string };
  clock: Clock;
  runLater: (task: () => Promise<void>) => void;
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
      botName: 'Eara',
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
 * Recall's webhook: once a meeting's final transcript is ready, memory ingests it
 * whole, in the joiner's scope. The bot id is the meeting's external id, so Recall
 * delivering it twice changes nothing. Ingesting runs after the 200: Recall wants
 * an answer within 15 seconds and ingest calls models.
 */
export function meetingWebhook(deps: MeetingDeps, write: MemoryWriter): Hono {
  return new Hono().post('/meetings/recall/webhook', async (c) => {
    const raw = await c.req.text();
    const signed = verifyRecallWebhook(
      {
        id: c.req.header('webhook-id'),
        timestamp: c.req.header('webhook-timestamp'),
        signature: c.req.header('webhook-signature'),
      },
      raw,
      deps.webhookSecret,
      deps.clock.now(),
    );
    if (!signed) throw new EaraError('unauthenticated', 'Unknown sender');
    let json: unknown = null;
    try {
      json = JSON.parse(raw);
    } catch {
      // Signed but not JSON: nothing for us; a 200 stops the retries.
    }
    const ready = transcriptReady(json);
    if (ready === null) return c.json({ ok: true });

    const { botId, meeting } = ready;
    deps.runLater(async () => {
      const transcript = await deps.recall.transcript(botId);
      const input = toTranscriptInput(
        botId,
        {
          title: meeting.title,
          startedAt: new Date(meeting.started_at),
          seriesKey: meeting.series_key ?? null,
          invitees: [],
        },
        transcript,
      );
      // Nobody spoke: nothing to remember.
      if (input.turns.length === 0) return;
      const result = await write.ingestTranscript(
        { workspaceId: meeting.workspace_id, personId: meeting.joiner_id },
        input,
      );
      logInfo('meeting ingested', { botId, episodes: result.episodes });
    });
    return c.json({ ok: true });
  });
}
