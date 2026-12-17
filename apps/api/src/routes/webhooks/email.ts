import { createEmailInbox } from '@eara/channels';
import { type ConnectionDirectory, EaraError } from '@eara/core';
import type { MemoryWriter } from '@eara/memory';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { logInfo } from '../../common/log.ts';
import { secretMatches } from '../../common/secret.ts';
import type { EmailConfig } from '../channels/email.ts';

const MAX_EMAIL_BYTES = 10 * 1024 * 1024;

/** Forwarded mail from the inbound mail service: no sign-in, a shared secret. */
export function emailWebhook(
  email: EmailConfig,
  deps: { connections: ConnectionDirectory },
  write: MemoryWriter,
): Hono {
  const inbox = createEmailInbox({
    ourDomain: email.domain,
    authservId: email.authservId,
    connections: deps.connections,
    buffer: (connection, message) => write.bufferMessage(connection, message),
  });
  return new Hono().post(
    '/channels/email/inbound',
    bodyLimit({
      maxSize: MAX_EMAIL_BYTES,
      onError: (c) => c.json({ error: { code: 'invalid_input', message: 'Email too large' } }, 413),
    }),
    async (c) => {
      if (!secretMatches(c.req.header('x-inbound-secret'), email.inboundSecret)) {
        throw new EaraError('unauthenticated', 'Unknown sender');
      }
      const recipient = c.req.header('x-envelope-to');
      if (recipient === undefined)
        throw new EaraError('invalid_input', 'x-envelope-to is required');
      const stored = await inbox.receive(Buffer.from(await c.req.arrayBuffer()), recipient);
      logInfo('email received', { stored });
      return c.json({ ok: true });
    },
  );
}
