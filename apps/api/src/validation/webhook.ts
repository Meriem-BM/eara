import { verifySvixWebhook } from '@eara/channels';
import { type Clock, EaraError } from '@eara/core';
import type { Context } from 'hono';

export async function readSignedWebhook(
  c: Context,
  prefix: 'svix' | 'webhook',
  secret: string,
  clock: Clock,
): Promise<unknown> {
  const raw = await c.req.text();
  const signed = verifySvixWebhook(
    {
      id: c.req.header(`${prefix}-id`),
      timestamp: c.req.header(`${prefix}-timestamp`),
      signature: c.req.header(`${prefix}-signature`),
    },
    raw,
    secret,
    clock.now(),
  );
  if (!signed) throw new EaraError('unauthenticated', 'Unknown sender');
  try {
    return JSON.parse(raw);
  } catch {
    // A signed non-JSON event is ignored so the provider stops retrying.
    return null;
  }
}
