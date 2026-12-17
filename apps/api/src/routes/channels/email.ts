import { addressFor, hashToken, newAddressToken } from '@eara/channels';
import type { MemoryWriter } from '@eara/memory';
import { Hono } from 'hono';
import type { ScopeEnv } from '../../common/types/context.ts';

export interface EmailConfig {
  domain: string;
  inboundSecret: string;
  authservId: string;
}

/** POST /channels/email/address: a signed-in member's own address to forward to. */
export function emailAddress(email: EmailConfig, write: MemoryWriter): Hono<ScopeEnv> {
  return new Hono<ScopeEnv>().post('/channels/email/address', async (c) => {
    const token = newAddressToken();
    await write.linkChannel(c.get('scope'), { channel: 'email', externalRef: hashToken(token) });
    // Shown once: only the hash is kept.
    return c.json({ address: addressFor(token, email.domain) });
  });
}
