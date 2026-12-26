import type { Scope } from '../../domain/conversation/people.ts';

// The tools members connect, like GitHub. Each connection belongs to one person, and only the
// access is stored, never what Eara reads with it.

export interface ToolAccess {
  accessToken: string;
  expiresAt: Date;
  /** Works once: using it gives a new pair, and the old one stops working. */
  refreshToken: string;
}

export interface ToolConnection extends ToolAccess {
  /** The name of their account there. */
  account: string;
  /** Revoked: the tool refused the access. The person has to connect again. */
  status: 'active' | 'revoked';
}

/** A member's own connection to one tool. Nobody else can read it. */
export interface ToolConnectionStore {
  get(scope: Scope): Promise<ToolConnection | null>;
  /** Connects, or reconnects (active again, with the new access). */
  save(scope: Scope, connection: ToolAccess & { account: string }): Promise<void>;
  /**
   * Replaces the access, one caller at a time. `change` gets what is stored now, and returns
   * what to store instead, or null when the tool refused it: the connection is then revoked.
   * Null when there is no active connection left.
   */
  renew(
    scope: Scope,
    change: (current: ToolAccess) => Promise<ToolAccess | null>,
  ): Promise<ToolAccess | null>;
  remove(scope: Scope): Promise<void>;
}
