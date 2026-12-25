import { type Answering, answerQuestion } from '@eara/agent';
import { logInfo } from '@eara/config';
import { Hono } from 'hono';
import { z } from 'zod';
import type { ScopeEnv } from '../../common/types/context.ts';
import { parseJsonBody } from '../../validation/request.ts';

const AskBody = z.object({
  question: z.string().trim().min(1).max(2_000),
  asOf: z.iso.datetime({ offset: true }).optional(),
});

/** POST /ask. Validate → answer → map. */
export function askRoutes(answering: Answering): Hono<ScopeEnv> {
  return new Hono<ScopeEnv>().post('/ask', async (c) => {
    const body = await parseJsonBody(c, AskBody);
    const answer = await answerQuestion(answering, {
      scope: c.get('scope'),
      surface: 'chat',
      origin: 'api',
      channelRef: null,
      question: body.question,
      ...(body.asOf === undefined ? {} : { asOf: new Date(body.asOf) }),
    });
    logInfo('ask', {
      abstained: answer.abstained,
      citations: answer.citations.length,
      latencyMs: answer.latencyMs,
    });
    return c.json(answer);
  });
}
