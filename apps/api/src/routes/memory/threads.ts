import { logInfo } from '@eara/config';
import { EaraError, TranscriptInput } from '@eara/core';
import type { MemoryWriter } from '@eara/memory';
import { Hono } from 'hono';
import { z } from 'zod';
import type { ScopeEnv } from '../../common/types/context.ts';
import { parseJsonBody } from '../../validation/body.ts';

const ThreadId = z.uuid();

/** POST /ingest/transcript and DELETE /threads/:id. Validate → call memory → map. */
export function threadRoutes(memory: MemoryWriter): Hono<ScopeEnv> {
  return new Hono<ScopeEnv>()
    .post('/ingest/transcript', async (c) => {
      const transcript = await parseJsonBody(c, TranscriptInput);
      const result = await memory.ingestTranscript(c.get('scope'), transcript);
      logInfo('ingest', {
        threadId: result.threadId,
        episodes: result.episodes,
        ...result.records,
        ms: result.ms,
      });
      return c.json(result);
    })
    .delete('/threads/:id', async (c) => {
      // A malformed id can't name any thread: same answer as an unknown one.
      const threadId = ThreadId.safeParse(c.req.param('id'));
      if (!threadId.success) throw new EaraError('not_found', 'thread not found');
      const result = await memory.deleteThread(c.get('scope'), threadId.data);
      logInfo('thread deleted', { ...result });
      return c.json({ retracted: result.retracted, kept: result.detached });
    });
}
