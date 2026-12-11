/**
 * Who a signed-in user is inside a workspace. Sign-in runs before there is a scope,
 * so this is the one lookup that happens outside one; it reveals only a person id.
 */
export interface MemberDirectory {
  /** The member with this (verified) email in the workspace, or null. Email case is ignored. */
  findMember(workspaceId: string, email: string): Promise<string | null>;
}
