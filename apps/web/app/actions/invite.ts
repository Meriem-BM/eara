'use server';

import { redirect } from 'next/navigation';
import { textOf } from '@web/common/utils/form.ts';
import { requireMembership } from '@web/data/membership.ts';
import { newInvite } from '@web/data/team.ts';

const PAGES = new Set(['/onboarding/team', '/home/team']);

/** Goes back to the page that asked, named in the form. */
export async function resetInvite(form: FormData): Promise<void> {
  const { workspaceId } = await requireMembership();
  await newInvite(workspaceId);
  const back = textOf(form, 'back');
  redirect(PAGES.has(back) ? back : '/home');
}
