import { createHmac, timingSafeEqual } from 'node:crypto';

// Webhooks signed the Svix way (Recall, Resend): HMAC-SHA256 over
// "<id>.<timestamp>.<raw body>", keyed with the secret (base64 after "whsec_"), sent
// as one or more "v1,<base64>". Each caller reads the three values from its headers.

/** An old message replayed later is refused. */
const TOLERANCE_SECONDS = 5 * 60;

export interface SvixHeaders {
  id: string | undefined;
  timestamp: string | undefined;
  signature: string | undefined;
}

export function verifySvixWebhook(
  headers: SvixHeaders,
  rawBody: string,
  secret: string,
  now: Date,
): boolean {
  const { id, timestamp, signature } = headers;
  if (id === undefined || timestamp === undefined || signature === undefined) return false;
  const sentAt = Number(timestamp);
  if (!Number.isInteger(sentAt) || Math.abs(now.getTime() / 1000 - sentAt) > TOLERANCE_SECONDS) {
    return false;
  }
  const key = Buffer.from(secret.replace(/^whsec_/, ''), 'base64');
  const expected = createHmac('sha256', key).update(`${id}.${timestamp}.${rawBody}`).digest();
  return signature.split(' ').some((entry) => {
    const [version, value] = entry.split(',');
    if (version !== 'v1' || value === undefined) return false;
    const given = Buffer.from(value, 'base64');
    return given.length === expected.length && timingSafeEqual(given, expected);
  });
}
