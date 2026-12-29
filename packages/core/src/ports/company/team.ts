import type { ChatRef } from '../../contracts/conversation.ts';
import type { Members, MyChannels } from '../../contracts/team.ts';
import type { Scope } from '../../domain/conversation/people.ts';

// Who works in the company.

/** Who works in the workspace, and what the asker linked. Read in a scope by any member. */
export interface TeamStore {
  /** The members (not contacts), oldest first. */
  members(scope: Scope): Promise<Members>;
  myChannels(scope: Scope): Promise<MyChannels>;
  /** The asker's own private chat with Eara, the latest they linked. Null without one. */
  privateChat(scope: Scope): Promise<ChatRef | null>;
  /** Every member's name and sign-in address, for inviting them. */
  memberAddresses(scope: Scope): Promise<{ personId: string; name: string; email: string }[]>;
}
