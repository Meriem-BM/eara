import type { HonoJsonWebKey } from 'hono/utils/jwt/jws';

/** The provider's signing keys, including the one named `kid` if it has it. */
export type KeySource = (kid: string | undefined) => Promise<HonoJsonWebKey[]>;

interface VerifiedUser {
  email: string;
}

/** Checks a sign-in token from the identity provider and says whose it is. */
export type TokenVerifier = (token: string) => Promise<VerifiedUser>;

export interface TokenVerifierConfig {
  keys: KeySource;
  issuer: string;
  audience: string;
}
