import { createHmac, timingSafeEqual } from 'node:crypto';

// Slack signs each request with the app's signing secret: v0=HMAC-SHA256 of
// "v0:<timestamp>:<body>". An old timestamp is refused, so a request seen once can't
// be sent again later.

const MAX_AGE_SECONDS = 5 * 60;

export function slackSignatureValid(
  secret: string,
  request: { timestamp: string | undefined; signature: string | undefined; body: string },
  now: Date,
): boolean {
  const { timestamp, signature, body } = request;
  if (timestamp === undefined || signature === undefined || !/^\d+$/.test(timestamp)) return false;
  if (Math.abs(now.getTime() / 1000 - Number(timestamp)) > MAX_AGE_SECONDS) return false;
  const expected = Buffer.from(
    `v0=${createHmac('sha256', secret).update(`v0:${timestamp}:${body}`).digest('hex')}`,
  );
  const given = Buffer.from(signature);
  return given.length === expected.length && timingSafeEqual(given, expected);
}
