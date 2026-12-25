import type { Role } from '../../domain/conversation/people.ts';

// Signing up, signing in and joining, before there is a scope.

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

/**
 * Who a signed-in user is inside a workspace. Sign-in runs before there is a scope,
 * so this is the one lookup that happens outside one. It reveals only a person id.
 */
export interface MemberDirectory {
  /** The member with this (verified) email in the workspace, or null. Email case is ignored. */
  findMember(workspaceId: string, email: string): Promise<string | null>;
}
