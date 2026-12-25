import type { Scope } from '../../domain/conversation/people.ts';

// The link that lets someone join.

export interface Invite {
  code: string;
  expiresAt: Date;
}

/** The workspace's invite link. Owner only: anyone else gets `forbidden`. */
export interface InviteStore {
  /** The invite, or null when there is none or it expired. */
  current(scope: Scope, now: Date): Promise<Invite | null>;
  /** A new code, valid for 7 days. The old one stops working. */
  reset(scope: Scope, now: Date): Promise<Invite>;
}
