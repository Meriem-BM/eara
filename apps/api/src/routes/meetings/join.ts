import { meetingBot, type RecallClient, type VoiceConfig } from '@eara/channels';
import { logInfo } from '@eara/config';
import type { AssistantStore, Clock, JobQueue } from '@eara/core';
import { Hono } from 'hono';
import { z } from 'zod';
import type { ScopeEnv } from '../../common/types/context.ts';
import { parseJsonBody } from '../../validation/body.ts';

export interface MeetingDeps extends VoiceConfig {
  recall: RecallClient;
  webhookSecret: string;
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
    const botName = (await deps.assistants.get(scope)).name;
    const bot = meetingBot(deps, { ...body, scope, botName }, now);
    const { botId } = await deps.recall.createBot(bot);
    logInfo('meeting joined', { botId });
    return c.json({ botId });
  });
}
