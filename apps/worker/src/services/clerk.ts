import { createClerkInvitations, type SignUpInvitations } from '@eara/channels';
import type { WorkerEnv } from '../config/env.ts';

/** Lets the people we invite sign up. Null without Clerk's key. */
export const connectClerk = ({
  CLERK_SECRET_KEY: secretKey,
}: WorkerEnv): SignUpInvitations | null =>
  secretKey ? createClerkInvitations({ secretKey, fetch }) : null;
