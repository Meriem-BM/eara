import { logInfo } from '@eara/config';
import { type AssistantStore, AssistantUpdate, type AssistantView } from '@eara/core';
import { Hono } from 'hono';
import type { ScopeEnv } from '../../common/types/context.ts';
import { parseJsonBody } from '../../validation/request.ts';

/** Unknown fields are refused, so a typo never silently does nothing. */
const AssistantBody = AssistantUpdate.strict();

/** GET /assistant (any member), with Eara's address, and PUT /assistant (the owner). */
export function assistantRoutes(
  assistants: AssistantStore,
  emailAddress: string | null,
): Hono<ScopeEnv> {
  return new Hono<ScopeEnv>()
    .get('/assistant', async (c) => {
      const view: AssistantView = { ...(await assistants.get(c.get('scope'))), emailAddress };
      return c.json(view);
    })
    .put('/assistant', async (c) => {
      const patch = await parseJsonBody(c, AssistantBody);
      await assistants.update(c.get('scope'), patch);
      logInfo('assistant updated', { fields: Object.keys(patch).length });
      return c.body(null, 204);
    });
}
