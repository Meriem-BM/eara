import type { Scope } from '../../domain/conversation/people.ts';

// The link that lets someone join.

export interface Invite {
  code: string;
  expiresAt: Date;
}

/** An invite found by its code alone. */
export interface OpenedInvite {
  /** The owner's scope: they are the one inviting. */
  scope: Scope;
  invite: Invite;
  /** How many invitations the company was emailed in the last day. */
  emailed: number;
}

/** The workspace's invite link. Owner only, unless you hold the code: else `forbidden`. */
export interface InviteStore {
  /** The invite, or null when there is none or it expired. */
  current(scope: Scope, now: Date): Promise<Invite | null>;
  /** A new code, valid for 7 days. The old one stops working. */
  reset(scope: Scope, now: Date): Promise<Invite>;
  /** For someone not signed in yet. Null for an unknown, reset or expired code. */
  byCode(code: string, now: Date): Promise<OpenedInvite | null>;
}
