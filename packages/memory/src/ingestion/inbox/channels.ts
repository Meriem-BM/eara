import { type ConversationChannel, EaraError, type Handle, type Scope } from '@eara/core';
import { assertMember } from '../../common/members.ts';
import type { WriteDeps } from '../../deps.ts';

export interface LinkRequest {
  channel: ConversationChannel;
  /** The chat id, or the hash of an address token. */
  externalRef: string;
  /** The member's own handle on that channel, e.g. their Telegram user id. */
  identity?: Handle;
}

/**
 * Links a chat or an address to the member's workspace, moving it if it was linked
 * anywhere else. A handle a contact held (they wrote before linking) becomes the
 * member's; a handle another member holds is refused, never moved.
 */
export async function linkChannel(
  deps: WriteDeps,
  scope: Scope,
  request: LinkRequest,
): Promise<{ connectionId: string }> {
  await assertMember(deps, scope);
  return deps.systemStore.withSystemScope(scope.workspaceId, async (tx) => {
    const { identity } = request;
    if (identity !== undefined) {
      // One account per member and channel: a code seen by someone else (posted in a
      // group, say) can't link their account to this member once theirs is linked.
      const held = await tx.findHandles(scope.personId, identity.kind);
      if (held.some((value) => value !== identity.value)) {
        throw new EaraError('conflict', 'Another account is already linked to this member');
      }
      await tx.addIdentity({ personId: scope.personId, ...identity, confidence: 1 });
      const [holder] = await tx.findPeopleByIdentity(identity.kind, [identity.value]);
      if (holder?.person.id !== scope.personId) {
        throw new EaraError('conflict', 'That account is already linked to another member');
      }
    }
    const connectionId = await tx.replaceConnection({
      id: deps.ids.uuid(),
      channel: request.channel,
      externalRef: request.externalRef,
      ownerId: scope.personId,
      createdAt: deps.clock.now(),
    });
    return { connectionId };
  });
}
