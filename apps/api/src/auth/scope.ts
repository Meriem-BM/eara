import { EaraError, type MemberDirectory, type Scope } from '@eara/core';
import { createMiddleware } from 'hono/factory';
import { z } from 'zod';
import type { TokenVerifier } from './token.ts';

/** The asker's scope, and the verified email it came from. */
export type ScopeEnv = { Variables: { scope: Scope; email: string } };

export interface AuthDeps {
  verifyToken: TokenVerifier;
  members: MemberDirectory;
}

const WorkspaceId = z.uuid();

/**
 * Sets the request's scope from who signed in, never from what the caller claims:
 * `Authorization: Bearer <token>` proves the email, `x-workspace-id` picks the
 * workspace, and the person is whichever member of it has that email.
 */
export function requireScope(deps: AuthDeps) {
  return createMiddleware<ScopeEnv>(async (c, next) => {
    const token = bearerToken(c.req.header('authorization'));
    if (token === null) throw new EaraError('unauthenticated', 'A bearer token is required');
    const { email } = await deps.verifyToken(token);

    const workspaceId = WorkspaceId.safeParse(c.req.header('x-workspace-id'));
    if (!workspaceId.success) throw new EaraError('invalid_input', 'x-workspace-id must be a UUID');

    const personId = await deps.members.findMember(workspaceId.data, email);
    if (personId === null) throw new EaraError('forbidden', 'Not a member of this workspace');

    c.set('scope', { workspaceId: workspaceId.data, personId });
    c.set('email', email);
    await next();
  });
}

function bearerToken(header: string | undefined): string | null {
  const match = header?.match(/^Bearer\s+(\S+)$/i);
  return match?.[1] ?? null;
}
