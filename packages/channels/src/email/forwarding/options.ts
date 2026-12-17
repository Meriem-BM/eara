import type { EmailOptions, ForwardingSettings } from '../../common/types/email.ts';
import { senderVerified } from '../parse/sender-verified.ts';

/**
 * For mail forwarded to our own inbound domain: every address on it is ours, and
 * only our mail server's Authentication-Results vouch for the sender.
 */
export const forwardingOptions = ({ ourDomain, authservId }: ForwardingSettings): EmailOptions => ({
  isOurs: (address) => address.endsWith(`@${ourDomain.toLowerCase()}`),
  senderVerified: (authResults, domain) => senderVerified(authResults, authservId, domain),
});
