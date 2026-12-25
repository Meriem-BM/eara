import { type ConversationChannel, EaraError, type Handle, type Scope } from '@eara/core';
import type { SystemTx } from '@eara/core/system-store';
import { assertMember } from '../../common/members.ts';
import type { WriteDeps } from '../../deps.ts';

export interface LinkRequest {
  channel: ConversationChannel;
  /** The chat id, or the hash of an address token. */
  externalRef: string;
  /** True for a group or channel. It stays with the team when this member leaves. */
  shared?: boolean;
  /** The member's own handle on that channel, e.g. their Telegram user id. */
  identity?: Handle;
}

/**
 * Links a chat or an address to the member's workspace, and removes any older link. If we knew
 * the account as a contact, it becomes the member's. If another member has it, this is refused.
 */
export async function linkChannel(
  deps: WriteDeps,
  scope: Scope,
  request: LinkRequest,
): Promise<{ connectionId: string }> {
  await assertMember(deps, scope);
  return deps.systemStore.withSystemScope(scope.workspaceId, async (tx) => {
    if (request.identity !== undefined) await claimAccount(tx, scope.personId, request.identity);
    const connectionId = await tx.replaceConnection({
      id: deps.ids.uuid(),
      channel: request.channel,
      externalRef: request.externalRef,
      ownerId: scope.personId,
      shared: request.shared ?? false,
      createdAt: deps.clock.now(),
    });
    return { connectionId };
  });
}

async function claimAccount(tx: SystemTx, personId: string, account: Handle): Promise<void> {
  // One account per member and channel. Someone else who sees this member's code can't use it
  // to link their own account.
  const linked = await tx.findHandles(personId, account.kind);
  if (linked.some((value) => value !== account.value)) {
    throw new EaraError('conflict', 'Another account is already linked to this member');
  }

  await tx.addIdentity({ personId, ...account, confidence: 1 });
  const [holder] = await tx.findPeopleByIdentity(account.kind, [account.value]);
  if (holder?.person.id !== personId) {
    throw new EaraError('conflict', 'That account is already linked to another member');
  }
}
