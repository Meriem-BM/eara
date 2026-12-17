import { createResendClient, type ResendClient } from '@eara/channels';
import type { WorkerEnv } from '../config/env.ts';

/** Reads and sends the assistant's email; null until the API key is set. */
export const connectResend = ({ RESEND_API_KEY: apiKey }: WorkerEnv): ResendClient | null =>
  apiKey ? createResendClient({ apiKey, fetch }) : null;
