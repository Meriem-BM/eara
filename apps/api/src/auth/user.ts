import { createMiddleware } from 'hono/factory';
import { signedInEmail } from './bearer.ts';
import type { TokenVerifier } from './token.ts';

export type UserEnv = { Variables: { email: string } };

/** For sign-up and joining: the person is signed in, but not in a workspace yet. */
export function requireUser(verifyToken: TokenVerifier) {
  return createMiddleware<UserEnv>(async (c, next) => {
    c.set('email', await signedInEmail(c, verifyToken));
    await next();
  });
}
