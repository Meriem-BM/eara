import { companyInvitation } from '@eara/channels';
import { logInfo } from '@eara/config';
import { z } from 'zod';
import { readWorkerEnv } from './config/env.ts';
import { connectClerk } from './services/clerk.ts';
import { connectResend } from './services/resend.ts';

// `pnpm invite you@company.com`: Eara invites someone to set up their company.

const to = z.email().safeParse(process.argv[2]);
if (!to.success) throw new Error('Usage: pnpm invite you@company.com');

const env = readWorkerEnv(process.env);
const email = connectResend(env);
const signUps = connectClerk(env);
if (email === null || signUps === null) {
  throw new Error('Needs RESEND_API_KEY, EMAIL_ADDRESS and CLERK_SECRET_KEY');
}

const link = await signUps.linkFor(to.data, new URL('/sign-up', env.APP_URL).toString());
const sent = await email.client.send(
  companyInvitation({
    to: to.data,
    address: email.address,
    appUrl: env.APP_URL,
    link,
    idempotencyKey: `company-invite:${crypto.randomUUID()}`,
  }),
);
logInfo('invitation', { sent });
