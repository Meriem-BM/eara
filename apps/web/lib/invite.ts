import { InviteView } from '@eara/core';
import { ApiError, api } from './api.ts';
import { env } from './env.ts';

export interface InviteLink {
  url: string;
  expiresAt: Date;
}

const linkOf = (invite: InviteView): InviteLink => ({
  url: new URL(`/join/${invite.code}`, env.NEXT_PUBLIC_APP_URL).toString(),
  expiresAt: new Date(invite.expiresAt),
});

/** The owner's invite link, made the first time it's needed (or once it expired). */
export async function ownerInvite(workspaceId: string): Promise<InviteLink> {
  try {
    return linkOf(await api(InviteView, '/invite', { workspaceId }));
  } catch (error) {
    if (!(error instanceof ApiError && error.status === 404)) throw error;
    return linkOf(await api(InviteView, '/invite/reset', { method: 'POST', workspaceId }));
  }
}
