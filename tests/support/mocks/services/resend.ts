import type { ReceivedEmail, ResendClient } from '@eara/channels';
import { EaraError, type OutgoingEmail } from '@eara/core';

/**
 * Resend, faked: the emails it would serve by id, what it sent, and the ask check's
 * verdict. A key it has sent before is not sent again, as Resend does.
 */
const received = new Map<string, ReceivedEmail>();
const outbox: OutgoingEmail[] = [];
export const resend: ResendClient = {
  receivedEmail: async (emailId) => {
    const email = received.get(emailId);
    if (email === undefined) throw new EaraError('channel_unavailable', 'resend: not_found');
    return email;
  },
  send: async (email) => {
    if (mail.failSends > 0) {
      mail.failSends -= 1;
      throw new EaraError('channel_unavailable', 'resend: application_error');
    }
    if (outbox.some((sentEmail) => sentEmail.idempotencyKey === email.idempotencyKey)) {
      return 'already_sent';
    }
    outbox.push(email);
    return 'sent';
  },
};
export const mail = {
  /** Eara's one address, which everyone writes to. */
  address: 'eara@mail.eara.test',
  contact: { address: 'hello@mail.eara.test', forwardTo: 'founder@example.test' },
  webhookSecret: `whsec_${Buffer.from('resend-webhook-secret-for-tests').toString('base64')}`,
  received,
  outbox,
  asks: false,
  /** How many sends fail before Resend works again. */
  failSends: 0,
  reset() {
    received.clear();
    outbox.length = 0;
    this.asks = false;
    this.failSends = 0;
  },
};
