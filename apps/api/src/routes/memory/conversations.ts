import type { RecentConversations } from '@eara/core';
import { Hono } from 'hono';
import type { AppDeps } from '../../common/types/app.ts';
import type { ScopeEnv } from '../../common/types/context.ts';

/** How many the dashboard shows, and how far back they go. */
const LIMIT = 5;
const WINDOW_MS = 30 * 24 * 60 * 60_000;

/** GET /conversations: the asker's own, newest first. */
export function conversationRoutes({
  agentLog,
  onboarding: { clock },
}: Pick<AppDeps, 'agentLog' | 'onboarding'>): Hono<ScopeEnv> {
  return new Hono<ScopeEnv>().get('/conversations', async (c) => {
    const turns = await agentLog.recentTurns(c.get('scope'), {
      since: new Date(clock.now().getTime() - WINDOW_MS),
      limit: LIMIT,
      withAnswer: true,
    });
    const conversations: RecentConversations = turns.flatMap(({ question, answer, origin, at }) =>
      answer === null ? [] : [{ question, answer, origin, at: at.toISOString() }],
    );
    return c.json(conversations);
  });
}
