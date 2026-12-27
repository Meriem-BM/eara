import { createResendClient } from '@eara/channels';
import type { HandlerDeps } from '../common/types/jobs.ts';
import type { WorkerEnv } from '../config/env.ts';

/** Reads and sends Eara's email at its one address. Null until both are set. */
export function connectResend({
  RESEND_API_KEY: apiKey,
  EMAIL_ADDRESS: address,
  CONTACT_ADDRESS: contact,
  CONTACT_FORWARD_TO: forwardTo,
}: WorkerEnv): HandlerDeps['email'] {
  if (!apiKey || !address) return null;
  return {
    client: createResendClient({ apiKey, fetch }),
    address,
    contact: contact && forwardTo ? { address: contact, forwardTo } : null,
  };
}
