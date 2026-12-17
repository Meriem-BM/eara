import { auth } from '@clerk/nextjs/server';
import { z } from 'zod';
import { env } from './env.ts';

// The API, called from the server only (Server Components and Server Actions) with
// the signed-in person's token. The browser never talks to the API.

/** A refusal from the API, by its code: not_found, conflict, forbidden, ... */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(`The API answered ${status} (${code})`);
  }
}

export interface Call {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  body?: unknown;
  /** The company the call is about; left out before the person belongs to one. */
  workspaceId?: string;
}

const ErrorBody = z.object({ error: z.object({ code: z.string() }) });

async function send(path: string, call: Call): Promise<Response> {
  const { getToken } = await auth();
  const token = await getToken({ template: env.CLERK_JWT_TEMPLATE });
  if (token === null) throw new ApiError(401, 'unauthenticated');
  const response = await fetch(new URL(path, env.EARA_API_URL), {
    method: call.method ?? 'GET',
    headers: {
      authorization: `Bearer ${token}`,
      ...(call.body === undefined ? {} : { 'content-type': 'application/json' }),
      ...(call.workspaceId === undefined ? {} : { 'x-workspace-id': call.workspaceId }),
    },
    ...(call.body === undefined ? {} : { body: JSON.stringify(call.body) }),
    cache: 'no-store',
  });
  if (!response.ok) {
    const body = ErrorBody.safeParse(await response.json().catch(() => null));
    throw new ApiError(response.status, body.success ? body.data.error.code : 'unknown');
  }
  return response;
}

/** Calls the API and parses its JSON answer with the schema. */
export async function api<T>(schema: z.ZodType<T>, path: string, call: Call = {}): Promise<T> {
  return schema.parse(await (await send(path, call)).json());
}

/** Calls the API for an answer with no body (204). */
export async function apiNoContent(path: string, call: Call = {}): Promise<void> {
  await send(path, call);
}
