import { createResendClient, type ResendClient } from '@eara/channels';
import type { WorkerEnv } from '../config/env.ts';

/** Reads and sends Eara's email at its one address. Null until both are set. */
export function connectResend({
  RESEND_API_KEY: apiKey,
  EMAIL_ADDRESS: address,
}: WorkerEnv): { client: ResendClient; address: string } | null {
  if (!apiKey || !address) return null;
  return { client: createResendClient({ apiKey, fetch }), address };
}
