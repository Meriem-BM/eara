import { type RecallClient, signMeetingSession } from '@eara/channels';
import type { AssistantStore, Clock, JobQueue } from '@eara/core';
import { Hono } from 'hono';
import { z } from 'zod';
import type { ScopeEnv } from '../../auth/scope.ts';
import { logInfo } from '../../common/log.ts';
import { parseJsonBody } from '../../validation/body.ts';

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
