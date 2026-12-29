import { EaraError } from '@eara/core';
import type { Context } from 'hono';
import { createMiddleware } from 'hono/factory';
import type { TokenVerifier } from '../auth/types/auth.ts';
import type { UserEnv } from '../common/types/context.ts';

const BEARER = /^Bearer\s+(\S+)$/i;

/** For sign-up and joining: the person is signed in, but not in a workspace yet. */
export function requireUser(verifyToken: TokenVerifier) {
  return createMiddleware<UserEnv>(async (c, next) => {
    c.set('email', await signedInEmail(c, verifyToken));
    await next();
  });
}

/** Who signed in, proven by the request's `Authorization: Bearer <token>`. */
export async function signedInEmail(c: Context, verifyToken: TokenVerifier): Promise<string> {
  const token = c.req.header('authorization')?.match(BEARER)?.[1];
  if (token === undefined) throw new EaraError('unauthenticated', 'A bearer token is required');
  const { email } = await verifyToken(token);
  return email;
}
