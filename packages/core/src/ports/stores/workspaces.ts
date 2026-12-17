import type { Scope } from '../../domain/conversation/people.ts';

/** A company someone can sign in to, and their place in it. */
export interface Membership {
  workspaceId: string;
  name: string;
  role: 'owner' | 'admin' | 'member';
}

export interface NewCompany {
  /** From a verified sign-in token, never from what the caller typed. */
  email: string;
  yourName: string;
  companyName: string;
}

export interface Joined {
  workspaceId: string;
  personId: string;
}

/** Before there is a scope: sign-up and joining. The email always comes from a verified token. */
export interface WorkspaceDirectory {
  membershipsOf(email: string): Promise<Membership[]>;
  /** Creates the company, or returns the one this person already owns (`created: false`). */
  createCompany(company: NewCompany): Promise<Joined & { created: boolean }>;
  /** Throws `not_found` for an unknown, reset or expired code. */
  join(code: string, who: { email: string; yourName: string }, now: Date): Promise<Joined>;
}

export interface Invite {
  code: string;
  expiresAt: Date;
}

/** The workspace's invite link. Owner only: anyone else gets `forbidden`. */
export interface InviteStore {
  /** The invite, or null when there is none or it expired. */
  current(scope: Scope, now: Date): Promise<Invite | null>;
  /** A new code, valid for 7 days; the old one stops working. */
  reset(scope: Scope, now: Date): Promise<Invite>;
}
