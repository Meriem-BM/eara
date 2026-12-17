import { logInfo } from '@eara/config';
import { type AssistantStore, AssistantUpdate } from '@eara/core';
import { Hono } from 'hono';
import type { ScopeEnv } from '../../common/types/context.ts';
import { parseJsonBody } from '../../validation/body.ts';

/** Unknown fields are refused, so a typo never silently does nothing. */
const AssistantBody = AssistantUpdate.strict();

/** GET /assistant (any member), PUT /assistant (the owner). Validate → call → map. */
export function assistantRoutes(assistants: AssistantStore): Hono<ScopeEnv> {
  return new Hono<ScopeEnv>()
    .get('/assistant', async (c) => c.json(await assistants.get(c.get('scope'))))
    .put('/assistant', async (c) => {
      const patch = await parseJsonBody(c, AssistantBody);
      await assistants.update(c.get('scope'), patch);
      logInfo('assistant updated', { fields: Object.keys(patch).length });
      return c.body(null, 204);
    });
}
