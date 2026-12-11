import { z } from 'zod';

// The few Clerk Backend API calls the dev auth scripts need, over plain fetch.
// Development instances only: these scripts create users and sessions at will.

const API = 'https://api.clerk.com/v1';

/** The JWT template the API's tokens come from, and the audience it stamps on them. */
export const TEMPLATE = 'eara';
export const AUDIENCE = 'eara-api';

const ClerkEnv = z.object({
  CLERK_SECRET_KEY: z.string().startsWith('sk_test_', 'must be a development key (sk_test_...)'),
  CLERK_PUBLISHABLE_KEY: z.string().regex(/^pk_(test|live)_/, 'must start with pk_test_'),
});
export type ClerkEnv = z.infer<typeof ClerkEnv>;

/** Errors name the variables, never their values. */
export function readClerkEnv(source: NodeJS.ProcessEnv): ClerkEnv {
  const parsed = ClerkEnv.safeParse(source);
  if (!parsed.success) {
    const names = parsed.error.issues.map((issue) => `${issue.path.join('.')} ${issue.message}`);
    throw new Error(`Missing or invalid env: ${names.join(', ')}`);
  }
  return parsed.data;
}

/** The instance's Frontend API URL, which a publishable key encodes as base64 "<host>$". */
export function frontendApiUrl(publishableKey: string): string {
  const host = Buffer.from(publishableKey.replace(/^pk_(test|live)_/, ''), 'base64').toString();
  if (!host.endsWith('$')) throw new Error('CLERK_PUBLISHABLE_KEY is not a Clerk publishable key');
  return `https://${host.slice(0, -1)}`;
}

const ClerkErrors = z.object({ errors: z.array(z.object({ code: z.string() })) });

export type ClerkRequest = <S extends z.ZodType>(
  schema: S,
  method: 'GET' | 'POST' | 'PATCH',
  path: string,
  body?: unknown,
) => Promise<z.output<S>>;

export function clerkApi(secretKey: string): ClerkRequest {
  return async (schema, method, path, body) => {
    const response = await fetch(`${API}${path}`, {
      method,
      headers: { authorization: `Bearer ${secretKey}`, 'content-type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(10_000),
    });
    const json: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      // Only Clerk's error codes: the query string and messages may hold an email.
      const codes = ClerkErrors.safeParse(json);
      const detail = codes.success ? `: ${codes.data.errors.map((e) => e.code).join(', ')}` : '';
      throw new Error(`Clerk ${method} ${path.split('?')[0]} failed (${response.status})${detail}`);
    }
    return schema.parse(json);
  };
}

const User = z.object({ id: z.string() });

export async function findUserId(clerk: ClerkRequest, email: string): Promise<string | null> {
  const users = await clerk(
    z.array(User),
    'GET',
    `/users?email_address=${encodeURIComponent(email)}`,
  );
  return users[0]?.id ?? null;
}

export async function createUser(clerk: ClerkRequest, email: string, displayName: string) {
  const [firstName, ...rest] = displayName.split(' ');
  return clerk(User, 'POST', '/users', {
    email_address: [email],
    first_name: firstName,
    last_name: rest.join(' '),
    skip_password_requirement: true,
  });
}
