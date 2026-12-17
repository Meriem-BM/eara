import type { EmailInboxDeps } from '../../common/types/email.ts';
import { parseInboundEmail } from '../parse/parse.ts';
import { emailToInbound } from '../to-inbound.ts';
import { hashToken, tokenOf } from './address.ts';
import { forwardingOptions } from './options.ts';

/**
 * Receives one email for one of our addresses. An address nobody has gets the same
 * answer as a good one, so addresses can't be probed.
 */
export const createEmailInbox = (deps: EmailInboxDeps) => ({
  receive: async (
    raw: Buffer,
    recipient: string,
  ): Promise<'buffered' | 'duplicate' | 'unknown'> => {
    const token = tokenOf(recipient, deps.ourDomain);
    if (token === null) return 'unknown';
    const connection = await deps.connections.findConnection('email', hashToken(token));
    if (connection === null) return 'unknown';

    const email = await parseInboundEmail(raw, forwardingOptions(deps));
    let stored: 'buffered' | 'duplicate' = 'duplicate';
    for (const message of emailToInbound(email)) {
      if ((await deps.buffer(connection, message)) === 'buffered') stored = 'buffered';
    }
    return stored;
  },
});
