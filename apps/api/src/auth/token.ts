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
const Claims = z.object({
  email: z.email(),
  email_verified: z.literal(true),
  exp: z.number(),
});

export function createTokenVerifier(config: TokenVerifierConfig): TokenVerifier {
  return async (token) => {
    const keys = await config.keys(keyIdOf(token));
    const claims = Claims.safeParse(await verifiedPayload(token, keys, config));
    if (!claims.success) {
      throw new EaraError('unauthenticated', 'The token must carry a verified email and an expiry');
    }
    return { email: claims.data.email };
  };
}

function keyIdOf(token: string): string | undefined {
  try {
    return Jwt.decode(token).header.kid;
  } catch (error) {
    throw new EaraError('unauthenticated', 'Malformed token', { cause: error });
  }
}

/** The token's payload, once its signature, issuer, audience and expiry check out. */
async function verifiedPayload(
  token: string,
  keys: Awaited<ReturnType<KeySource>>,
  { issuer, audience }: TokenVerifierConfig,
): Promise<JWTPayload> {
  try {
    return await Jwt.verifyWithJwks(token, {
      keys,
      allowedAlgorithms: ALGORITHMS,
      // Not when it was issued: the provider's clock may be a moment ahead of ours, and the
      // expiry already limits how long a token works.
      verification: { iss: issuer, aud: audience, iat: false },
    });
  } catch (error) {
    throw new EaraError('unauthenticated', 'Invalid or expired token', { cause: error });
  }
}
