import { EaraError } from '@eara/core';
import { Jwt } from 'hono/utils/jwt';
import type { JWTPayload } from 'hono/utils/jwt/types';
import { z } from 'zod';
import type { KeySource } from './jwks.ts';

export interface VerifiedUser {
  email: string;
}

/** Checks a sign-in token from the identity provider and says whose it is. */
export type TokenVerifier = (token: string) => Promise<VerifiedUser>;

export interface TokenVerifierConfig {
  keys: KeySource;
  issuer: string;
  audience: string;
}

// Asymmetric only: the API holds the provider's public keys, never a shared secret.
const ALGORITHMS = ['RS256', 'ES256'] as const;

// An email the provider hasn't verified could be anyone's, so it can't name a member.
const Claims = z.object({ email: z.email(), email_verified: z.literal(true), exp: z.number() });

export function createTokenVerifier(config: TokenVerifierConfig): TokenVerifier {
  return async (token) => {
    const kid = decodeKid(token);
    const keys = await config.keys(kid);
    let payload: JWTPayload;
    try {
      payload = await Jwt.verifyWithJwks(token, {
        keys,
        allowedAlgorithms: ALGORITHMS,
        verification: { iss: config.issuer, aud: config.audience },
      });
    } catch (error) {
      throw new EaraError('unauthenticated', 'Invalid or expired token', { cause: error });
    }
    const claims = Claims.safeParse(payload);
    if (!claims.success) {
      throw new EaraError('unauthenticated', 'The token must carry a verified email and an expiry');
    }
    return { email: claims.data.email };
  };
}

function decodeKid(token: string): string | undefined {
  try {
    return Jwt.decode(token).header.kid;
  } catch (error) {
    throw new EaraError('unauthenticated', 'Malformed token', { cause: error });
  }
}
