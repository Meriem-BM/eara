import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Scope } from '@eara/core';

// A one-time code that links a chat account to a member. It says who is linking and until when,
// signed, so no table is needed. Telegram allows 64 characters: two uuids, a 4-byte expiry and a
// 10-byte signature make 62.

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
