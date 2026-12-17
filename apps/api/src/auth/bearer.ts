import { EaraError } from '@eara/core';
import type { Context } from 'hono';
import type { TokenVerifier } from './token.ts';

const BEARER = /^Bearer\s+(\S+)$/i;

/** Who signed in, proven by the request's `Authorization: Bearer <token>`. */
export async function signedInEmail(c: Context, verifyToken: TokenVerifier): Promise<string> {
  const token = c.req.header('authorization')?.match(BEARER)?.[1];
  if (token === undefined) throw new EaraError('unauthenticated', 'A bearer token is required');
  const { email } = await verifyToken(token);
  return email;
}
