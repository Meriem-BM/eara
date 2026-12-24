import { createHmac, timingSafeEqual } from 'node:crypto';

// Claims that travel through a browser or another service and must come back unchanged:
// "<claims>.<signature>". They can be read by anyone, so they never hold a secret.

const mac = (payload: string, key: string | Buffer) =>
  createHmac('sha256', key).update(payload).digest('base64url');

export function signToken(claims: object, key: string | Buffer): string {
  const payload = Buffer.from(JSON.stringify(claims)).toString('base64url');
  return `${payload}.${mac(payload, key)}`;
}

/** The claims, still to be parsed, or null if they were changed or signed with another key. */
export function openToken(token: string, key: string | Buffer): unknown {
  const [payload, signature, ...rest] = token.split('.');
  if (payload === undefined || signature === undefined || rest.length > 0) return null;
  const expected = Buffer.from(mac(payload, key));
  const given = Buffer.from(signature);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
}
