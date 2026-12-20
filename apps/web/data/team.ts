import { cache } from 'react';
import { InviteView, Members } from '@eara/core';
import { api } from '@web/lib/api.ts';
import { env } from '@web/lib/env.ts';
import { orNull } from '@web/lib/errors.ts';

export interface InviteLink {
  url: string;
  expiresAt: Date;
}

export const getMembers = cache(
  (workspaceId: string): Promise<Members> => api(Members, '/members', { workspaceId }),
);

/** The owner's invite link, made the first time it's needed (or once it expired). */
export async function getInvite(workspaceId: string): Promise<InviteLink> {
  const invite =
    (await orNull(api(InviteView, '/invite', { workspaceId }))) ?? (await newInvite(workspaceId));
  return {
    url: new URL(`/join/${invite.code}`, env.NEXT_PUBLIC_APP_URL).toString(),
    expiresAt: new Date(invite.expiresAt),
  };
}

/** The old link stops working. */
export const newInvite = (workspaceId: string): Promise<InviteView> =>
  api(InviteView, '/invite/reset', { method: 'POST', workspaceId });
