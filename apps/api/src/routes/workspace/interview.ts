import type { createWebInterview } from '@eara/channels';
import { logInfo } from '@eara/config';
import { InterviewAnswer } from '@eara/core';
import { Hono } from 'hono';
import type { ScopeEnv } from '../../common/types/context.ts';
import { parseJsonBody } from '../../validation/request.ts';

export function interviewRoutes(interview: ReturnType<typeof createWebInterview>): Hono<ScopeEnv> {
  return new Hono<ScopeEnv>()
    .get('/interview', async (c) => c.json(await interview.status(c.get('scope'))))
    .post('/interview/answer', async (c) => {
      const body = await parseJsonBody(c, InterviewAnswer);
      const status = await interview.answer(c.get('scope'), c.get('email'), body);
      logInfo('interview answered', { step: body.step });
      return c.json(status);
    })
    .put('/interview/answer', async (c) => {
      const body = await parseJsonBody(c, InterviewAnswer);
      const status = await interview.correct(c.get('scope'), c.get('email'), body);
      logInfo('interview answer corrected', { step: body.step });
      return c.json(status);
    });
}
