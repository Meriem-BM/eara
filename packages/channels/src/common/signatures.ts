import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Scope } from '@eara/core';

// Checking that a link code or a webhook is genuine.

// ---- link codes ------------------------------------------------------------
//
// A one-time code that links a chat account to a member: Telegram's t.me/<bot>?start=<code>,
// Discord's `link <code>`. The code says who is linking and until when, signed, so no
// table is needed. Telegram's start parameter, the strictest, allows 64 characters of
// [A-Za-z0-9_-]: two uuids, a 4-byte expiry and a 10-byte signature make 46 bytes, 62
// characters of base64url.

const TTL_SECONDS = 15 * 60;
const MAC_BYTES = 10;
const PAYLOAD_BYTES = 16 + 16 + 4;
const CODE = /^[\w-]{62}$/;

export function signLinkCode(subject: Scope, secret: string, now: Date): string {
  const payload = Buffer.alloc(PAYLOAD_BYTES);
  Buffer.from(subject.workspaceId.replaceAll('-', ''), 'hex').copy(payload, 0);
  Buffer.from(subject.personId.replaceAll('-', ''), 'hex').copy(payload, 16);
  payload.writeUInt32BE(Math.floor(now.getTime() / 1000) + TTL_SECONDS, 32);
  return Buffer.concat([payload, mac(payload, secret)]).toString('base64url');
}

/** Whether this could be a code at all, valid or not. A word someone wrote never is. */
export const looksLikeLinkCode = (text: string): boolean => CODE.test(text);

/** Who the code is for, or null if it was changed, signed with another secret or expired. */
export function verifyLinkCode(code: string, secret: string, now: Date): Scope | null {
  const bytes = Buffer.from(code, 'base64url');
  if (bytes.length !== PAYLOAD_BYTES + MAC_BYTES || bytes.toString('base64url') !== code) {
    return null;
  }
  const payload = bytes.subarray(0, PAYLOAD_BYTES);
  if (!timingSafeEqual(bytes.subarray(PAYLOAD_BYTES), mac(payload, secret))) return null;
  if (payload.readUInt32BE(32) < Math.floor(now.getTime() / 1000)) return null;
  return { workspaceId: uuid(payload.subarray(0, 16)), personId: uuid(payload.subarray(16, 32)) };
}

const mac = (payload: Buffer, secret: string): Buffer =>
  createHmac('sha256', secret).update(payload).digest().subarray(0, MAC_BYTES);

function uuid(bytes: Buffer): string {
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

// ---- webhooks --------------------------------------------------------------
//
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
