import { readFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import {
  AUDIENCE,
  clerkApi,
  createUser,
  findUserId,
  frontendApiUrl,
  readClerkEnv,
  TEMPLATE,
} from './clerk.ts';

// `pnpm auth:setup`: makes a Clerk development instance ready for Eara. Safe to rerun.
//  1. the "eara" JWT template, whose tokens carry what the API checks: our audience,
//     the user's primary email, and whether Clerk verified it;
//  2. a Clerk user for each Fernway member (contacts have no login), so you can sign
//     in as any of them;
//  3. prints the AUTH_* lines for .env.

const CLAIMS = {
  aud: AUDIENCE,
  email: '{{user.primary_email_address}}',
  email_verified: '{{user.email_verified}}',
};
// Apps fetch a fresh token per request; the CLI asks for a longer one (auth:token).
const LIFETIME_SECONDS = 60;

const PEOPLE_FILE = path.join(import.meta.dirname, '../../../evals/fixtures/fernway/people.json');
const Members = z.array(
  z.object({ displayName: z.string(), email: z.email(), role: z.string().nullable() }),
);

const env = readClerkEnv(process.env);
const clerk = clerkApi(env.CLERK_SECRET_KEY);

const Template = z.object({ id: z.string(), name: z.string() });
const templates = await clerk(z.array(Template), 'GET', '/jwt_templates');
const template = { name: TEMPLATE, claims: CLAIMS, lifetime: LIFETIME_SECONDS };
const existing = templates.find((t) => t.name === TEMPLATE);
if (existing === undefined) await clerk(Template, 'POST', '/jwt_templates', template);
else await clerk(Template, 'PATCH', `/jwt_templates/${existing.id}`, template);
console.log(`JWT template "${TEMPLATE}": ${existing === undefined ? 'created' : 'updated'}`);

const members = Members.parse(JSON.parse(readFileSync(PEOPLE_FILE, 'utf8'))).filter(
  (person) => person.role !== null,
);
for (const member of members) {
  const found = await findUserId(clerk, member.email);
  if (found === null) await createUser(clerk, member.email, member.displayName);
  console.log(`user ${member.email}: ${found === null ? 'created' : 'exists'}`);
}

const issuer = frontendApiUrl(env.CLERK_PUBLISHABLE_KEY);
console.log(`\nPut these in .env:\nAUTH_JWKS_URL=${issuer}/.well-known/jwks.json`);
console.log(`AUTH_ISSUER=${issuer}\nAUTH_AUDIENCE=${AUDIENCE}`);
