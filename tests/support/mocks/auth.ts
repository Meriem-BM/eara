import { createTokenVerifier } from '@api/auth/token.ts';
import type { ScopeDeps } from '@api/middlewares/scope.ts';
import type { MemberDirectory } from '@eara/core';
import { Jwt } from 'hono/utils/jwt';
import type { HonoJsonWebKey } from 'hono/utils/jwt/jws';

// A stand-in identity provider: one ES256 key pair, tokens signed with it, and the
// real verifier pointed at its public key. Nothing in the API is faked.

export const ISSUER = 'https://auth.example.test/';
export const AUDIENCE = 'eara-api';
const NOW = Math.floor(Date.now() / 1000);

async function keyPair(kid: string) {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
    'sign',
    'verify',
  ]);
  const extra = { kid, alg: 'ES256' };
  return {
    privateKey: { ...(await crypto.subtle.exportKey('jwk', pair.privateKey)), ...extra },
    publicKey: { ...(await crypto.subtle.exportKey('jwk', pair.publicKey)), ...extra },
  };
}

export const providerKey = await keyPair('test-key');
/** A key the API doesn't know: tokens signed with it are forgeries. */
export const strangerKey = await keyPair('test-key');

export interface TokenClaims {
  email_verified?: boolean;
  iss?: string;
  aud?: string;
  /** null leaves the token without an expiry. */
  exp?: number | null;
}

export function signToken(
  email: string,
  claims: TokenClaims = {},
  key: HonoJsonWebKey = providerKey.privateKey,
): Promise<string> {
  const { exp = NOW + 3600, ...rest } = claims;
  const payload = {
    sub: `user|${email}`,
    email,
    email_verified: true,
    iss: ISSUER,
    aud: AUDIENCE,
    iat: NOW,
    ...rest,
  };
  return Jwt.sign(exp === null ? payload : { ...payload, exp }, key);
}

/** Nobody is a member unless a test says otherwise. */
const noMembers: MemberDirectory = { findMember: async () => null };

export function testAuth(members: MemberDirectory = noMembers): ScopeDeps {
  return {
    verifyToken: createTokenVerifier({
      keys: async () => [providerKey.publicKey],
      issuer: ISSUER,
      audience: AUDIENCE,
    }),
    members,
  };
}

export async function signedIn(workspaceId: string, email: string) {
  return {
    authorization: `Bearer ${await signToken(email)}`,
    'x-workspace-id': workspaceId,
    'content-type': 'application/json',
  };
}
