import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

// Tokens (calendar refresh tokens, Slack bot tokens) are sealed before they reach the
// database, so a copy of it (a backup, a leaked dump) holds no usable access. AES-256-GCM:
// a wrong key or a changed byte fails to open, it never yields garbage.

const VERSION = 'v1';

/** `v1.<iv>.<tag>.<ciphertext>`, each part base64url. */
export function sealToken(key: Buffer, plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const sealed = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return [VERSION, iv, cipher.getAuthTag(), sealed]
    .map((part) => (typeof part === 'string' ? part : part.toString('base64url')))
    .join('.');
}

/** The token; throws if the key is wrong or the value was changed. */
export function openToken(key: Buffer, sealed: string): string {
  const [version, iv, tag, data] = sealed.split('.');
  if (version !== VERSION || iv === undefined || tag === undefined || data === undefined) {
    throw new Error('unreadable sealed token');
  }
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64url'));
  decipher.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([
    decipher.update(Buffer.from(data, 'base64url')),
    decipher.final(),
  ]).toString('utf8');
}
