import { auth } from '@clerk/nextjs/server';
import { z } from 'zod';
import { env } from './env.ts';
import { ApiError } from './errors.ts';
import { request } from './request.ts';

// Called from the server only, with the signed-in person's token. The browser never
// talks to the API.

export interface Call {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  body?: unknown;
  /** Left out before the person belongs to a company. */
  workspaceId?: string;
}

const ErrorBody = z.object({ error: z.object({ code: z.string() }) });

/** Calls the API and parses its JSON answer with the schema. */
export async function api<T>(schema: z.ZodType<T>, path: string, call: Call = {}): Promise<T> {
  const response = await send(path, call);
  return schema.parse(await response.json());
}

/** Calls the API for an answer with no body. */
export async function apiNoContent(path: string, call: Call = {}): Promise<void> {
  await send(path, call);
}

/** Posts to the API for someone who has no account yet. */
export async function postSignedOut(path: string, body: unknown): Promise<void> {
  await answer(path, { method: 'POST', body }, new Headers());
}

const send = async (path: string, call: Call): Promise<Response> =>
  answer(path, call, new Headers({ authorization: `Bearer ${await signInToken()}` }));

async function answer(
  path: string,
  { method = 'GET', body, workspaceId }: Call,
  headers: Headers,
): Promise<Response> {
  if (body !== undefined) headers.set('content-type', 'application/json');
  if (workspaceId !== undefined) headers.set('x-workspace-id', workspaceId);

  const response = await request(new URL(path, env.EARA_API_URL), {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (!response.ok) throw await refusal(response);
  return response;
}

async function signInToken(): Promise<string> {
  const { getToken } = await auth();
  const token = await getToken({ template: env.CLERK_JWT_TEMPLATE });
  if (token === null) throw new ApiError(401, 'unauthenticated');
  return token;
}

async function refusal(response: Response): Promise<ApiError> {
  const body = ErrorBody.safeParse(await response.json().catch(() => null));
  return new ApiError(response.status, body.success ? body.data.error.code : 'unknown');
}
