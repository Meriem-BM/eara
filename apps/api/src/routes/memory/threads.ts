import { logInfo } from '@eara/config';
import { EaraError } from '@eara/core';
import type { MemoryWriter } from '@eara/memory';
import { Hono } from 'hono';
import { z } from 'zod';
import type { ScopeEnv } from '../../common/types/context.ts';

const ThreadId = z.uuid();

/** DELETE /threads/:id: forget a conversation. */
export function threadRoutes(memory: MemoryWriter): Hono<ScopeEnv> {
  return new Hono<ScopeEnv>().delete('/threads/:id', async (c) => {
    // A malformed id can't name any thread: same answer as an unknown one.
    const threadId = ThreadId.safeParse(c.req.param('id'));
    if (!threadId.success) throw new EaraError('not_found', 'thread not found');
    const result = await memory.deleteThread(c.get('scope'), threadId.data);
    logInfo('thread deleted', { ...result });
    return c.json({ retracted: result.retracted, kept: result.detached });
  });
}
