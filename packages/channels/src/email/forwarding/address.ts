import { createHash, randomBytes } from 'node:crypto';

// Each member forwards to their own secret address, memory+<token>@<domain>. The token
// says which workspace and member the email is for; only its hash is stored.

const BASE32 = 'abcdefghijklmnopqrstuvwxyz234567';

/** 16 random bytes as 26 lowercase base32 characters: safe in an email address. */
export function newAddressToken(): string {
  let bits = 0;
  let value = 0;
  let token = '';
  for (const byte of randomBytes(16)) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      token += BASE32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) token += BASE32[(value << (5 - bits)) & 31];
  return token;
}

export const addressFor = (token: string, domain: string): string => `memory+${token}@${domain}`;

/** The token in one of our addresses, or null for any other address. */
export function tokenOf(address: string, domain: string): string | null {
  const match = /^memory\+([a-z2-7]+)@(.+)$/.exec(address.trim().toLowerCase());
  return match?.[2] === domain.toLowerCase() ? (match[1] ?? null) : null;
}

export const hashToken = (token: string): string =>
  createHash('sha256').update(token).digest('hex');
