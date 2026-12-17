import type { Connection, ConnectionDirectory, InboundMessage } from '@eara/core';
import { hashToken, tokenOf } from './address.ts';
import { forwardingOptions, parseInboundEmail } from './parse.ts';
import { emailToInbound } from './to-inbound.ts';

export interface EmailInboxDeps {
  /** Our inbound domain: addresses on it are ours, not people. */
  ourDomain: string;
  /** The name our mail server writes in Authentication-Results. */
  authservId: string;
  connections: ConnectionDirectory;
  buffer(connection: Connection, message: InboundMessage): Promise<'buffered' | 'duplicate'>;
}

/**
 * Receives one email for one of our addresses. An address nobody has gets the same
 * answer as a good one, so addresses can't be probed.
 */
export function createEmailInbox(deps: EmailInboxDeps) {
  return {
    receive: async (
      raw: Buffer,
      recipient: string,
    ): Promise<'buffered' | 'duplicate' | 'unknown'> => {
      const token = tokenOf(recipient, deps.ourDomain);
      const connection =
        token === null ? null : await deps.connections.findConnection('email', hashToken(token));
      if (connection === null) return 'unknown';
      const messages = emailToInbound(await parseInboundEmail(raw, forwardingOptions(deps)));
      let stored: 'buffered' | 'duplicate' = 'duplicate';
      for (const message of messages) {
        if ((await deps.buffer(connection, message)) === 'buffered') stored = 'buffered';
      }
      return stored;
    },
  };
}
