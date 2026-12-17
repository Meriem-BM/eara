'use server';

import { GoogleStart } from '@eara/core';
import { redirect } from 'next/navigation';
import { api, apiNoContent } from './api.ts';
import { requireMembership } from './membership.ts';

/** Off to Google's sign-in, read-only calendar access; Google comes back to /calendar/google/callback. */
export async function connectGoogle(): Promise<void> {
  const { workspaceId } = await requireMembership();
  const { url } = await api(GoogleStart, '/calendar/google/start', { method: 'POST', workspaceId });
  redirect(url);
}

/** Disconnects the member's own calendar; Google is asked to take the access back. */
export async function disconnectGoogle(): Promise<void> {
  const { workspaceId } = await requireMembership();
  await apiNoContent('/calendar/google', { method: 'DELETE', workspaceId });
  redirect('/home/channels');
}
