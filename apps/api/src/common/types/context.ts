import type { Scope } from '@eara/core';

// What the middlewares put on a request for its route to read.

/** Signed in, but not in a workspace yet. */
export type UserEnv = { Variables: { email: string } };

/** A member of the workspace the request names. */
export type ScopeEnv = { Variables: { scope: Scope; email: string } };
