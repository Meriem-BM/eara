import { EaraError, type MemberDirectory } from '@eara/core';
import type { Context } from 'hono';
import { createMiddleware } from 'hono/factory';
import { z } from 'zod';
import type { TokenVerifier } from '../auth/types/auth.ts';
import type { ScopeEnv } from '../common/types/context.ts';
import { signedInEmail } from './user.ts';

export interface ScopeDeps {
  verifyToken: TokenVerifier;
  members: MemberDirectory;
}

const WorkspaceId = z.uuid();

/**
 * Sets the request's scope from who signed in, never from what the caller claims: the
 * token proves the email, and the person is whichever member of the workspace has it.
 */
export function requireScope({ verifyToken, members }: ScopeDeps) {
  return createMiddleware<ScopeEnv>(async (c, next) => {
    const email = await signedInEmail(c, verifyToken);
    const workspaceId = requestedWorkspace(c);
    const personId = await members.findMember(workspaceId, email);
    if (personId === null) throw new EaraError('forbidden', 'Not a member of this workspace');

    c.set('scope', { workspaceId, personId });
    c.set('email', email);
    await next();
  });
}

function requestedWorkspace(c: Context): string {
  const id = WorkspaceId.safeParse(c.req.header('x-workspace-id'));
  if (!id.success) throw new EaraError('invalid_input', 'x-workspace-id must be a UUID');
  return id.data;
}
