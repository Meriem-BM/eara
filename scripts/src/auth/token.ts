import { parseArgs } from 'node:util';
import { z } from 'zod';
import { clerkApi, findUserId, readClerkEnv, TEMPLATE } from './clerk.ts';

// `pnpm -s auth:token <email> [--minutes 60]`: signs in as that Clerk user and prints
// an "eara" token, and nothing else on stdout, so it can feed the CLI:
//   export EARA_TOKEN=$(pnpm -s auth:token sara@kestrel.test)
// The session is revoked right after: the token stays valid until it expires.

const { positionals, values } = parseArgs({
  args: process.argv.slice(2),
  allowPositionals: true,
  options: { minutes: { type: 'string', default: '60' } },
});
const email = positionals[0];
const minutes = z.coerce
  .number()
  .int()
  .min(1)
  .max(24 * 60)
  .safeParse(values.minutes);
if (email === undefined || !minutes.success) {
  console.error('usage: pnpm -s auth:token <email> [--minutes 1-1440]');
  process.exit(2);
}

const clerk = clerkApi(readClerkEnv(process.env).CLERK_SECRET_KEY);
const userId = await findUserId(clerk, email);
if (userId === null) {
  console.error('No Clerk user with that email. Run `pnpm auth:setup` first.');
  process.exit(1);
}
const Session = z.object({ id: z.string() });
const session = await clerk(Session, 'POST', '/sessions', { user_id: userId });
const { jwt } = await clerk(
  z.object({ jwt: z.string() }),
  'POST',
  `/sessions/${session.id}/tokens/${TEMPLATE}`,
  { expires_in_seconds: minutes.data * 60 },
);
await clerk(Session, 'POST', `/sessions/${session.id}/revoke`);
process.stdout.write(`${jwt}\n`);
