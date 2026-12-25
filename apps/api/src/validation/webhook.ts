import { createHash, timingSafeEqual } from 'node:crypto';
import { verifySvixWebhook } from '@eara/channels';
import { type Clock, EaraError } from '@eara/core';
import type { Context } from 'hono';

// Webhooks have no sign-in: each proves who sent it with a signature or a shared secret.

/** The body of a webhook signed the Svix way (Resend, Recall), or null when it isn't JSON. */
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
  return jsonOrNull(raw);
}

/** A sender we trust that sends no JSON is ignored, so it stops trying again. */
export function jsonOrNull(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/** Compares a shared secret in constant time. Hashing first makes the lengths equal. */
export function secretMatches(given: string | undefined, expected: string): boolean {
  if (given === undefined) return false;
  const digest = (value: string) => createHash('sha256').update(value).digest();
  return timingSafeEqual(digest(given), digest(expected));
}
