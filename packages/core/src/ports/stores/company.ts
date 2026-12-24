import type { Members, MyChannels } from '../../contracts/team.ts';
import type { Role, Scope } from '../../domain/conversation/people.ts';

/** A company someone can sign in to, and their place in it. */
export interface Membership {
  workspaceId: string;
  name: string;
  role: Role;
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
  /** A new code, valid for 7 days. The old one stops working. */
  reset(scope: Scope, now: Date): Promise<Invite>;
}

/**
 * Who a signed-in user is inside a workspace. Sign-in runs before there is a scope,
 * so this is the one lookup that happens outside one. It reveals only a person id.
 */
export interface MemberDirectory {
  /** The member with this (verified) email in the workspace, or null. Email case is ignored. */
  findMember(workspaceId: string, email: string): Promise<string | null>;
}

/** Who works in the workspace, and what the asker linked. Read in a scope by any member. */
export interface TeamStore {
  /** The members (not contacts), oldest first. */
  members(scope: Scope): Promise<Members>;
  myChannels(scope: Scope): Promise<MyChannels>;
  /** Every member's name and sign-in address, for inviting them. */
  memberAddresses(scope: Scope): Promise<{ personId: string; name: string; email: string }[]>;
}
