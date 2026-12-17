import { EaraError } from '@eara/core';
import { createMiddleware } from 'hono/factory';
import type { TokenVerifier } from './token.ts';

export type UserEnv = { Variables: { email: string } };

/**
 * Sign-up and joining happen before the person belongs to a workspace: these routes
 * need only who signed in, proven by the token exactly as for every other route.
 */
export function requireUser(verifyToken: TokenVerifier) {
  return createMiddleware<UserEnv>(async (c, next) => {
    const match = c.req.header('authorization')?.match(/^Bearer\s+(\S+)$/i);
    if (match?.[1] === undefined)
      throw new EaraError('unauthenticated', 'A bearer token is required');
    const { email } = await verifyToken(match[1]);
    c.set('email', email);
    await next();
  });
}
