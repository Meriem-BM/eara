'use server';

import { InviteView } from '@eara/core';
import { redirect } from 'next/navigation';
import { api } from './api.ts';
import { requireMembership } from './membership.ts';

const BACK = new Set(['/start/team', '/home', '/home/team']);

/** A new invite link; the old one stops working. */
export async function resetInvite(form: FormData): Promise<void> {
  const { workspaceId } = await requireMembership();
  await api(InviteView, '/invite/reset', { method: 'POST', workspaceId });
  const back = String(form.get('back'));
  redirect(BACK.has(back) ? back : '/home');
}
