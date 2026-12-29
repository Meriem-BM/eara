import { meetingBot, meetingTimeIsUp } from '@eara/channels';
import { logInfo } from '@eara/config';
import { EaraError } from '@eara/core';
import { Hono } from 'hono';
import { z } from 'zod';
import type { MeetingDeps } from '../../common/types/app.ts';
import type { ScopeEnv } from '../../common/types/context.ts';
import { parseJsonBody } from '../../validation/request.ts';

const MeetingToJoin = z.object({
  meetingUrl: z.url({ protocol: /^https$/ }),
  title: z.string().trim().min(1).max(200),
  seriesKey: z.string().trim().min(1).max(200).optional(),
});

/** POST /meetings/join: Eara joins, in the name of the member who asked. */
export function meetingRoutes(deps: MeetingDeps): Hono<ScopeEnv> {
  return new Hono<ScopeEnv>().post('/meetings/join', async (c) => {
    const body = await parseJsonBody(c, MeetingToJoin);
    const scope = c.get('scope');
    const now = deps.clock.now();
    if (await meetingTimeIsUp(deps, scope.workspaceId, now, now)) {
      throw new EaraError('limit_reached', 'The company has used its meeting time for today');
    }
    const botName = (await deps.assistants.get(scope)).name;
    const bot = meetingBot(deps, { ...body, scope, botName }, now);
    const { botId } = await deps.recall.createBot(bot);
    logInfo('meeting joined', { botId });
    return c.json({ botId });
  });
}
