'use server';

import { redirect } from 'next/navigation';
import { textOf } from '@web/common/utils/form.ts';
import { companyOf } from '@web/data/membership.ts';
import { newInvite } from '@web/data/team.ts';

const PAGES = new Set(['/onboarding/team', '/home/team']);

/** Goes back to the page that asked, named in the form, with the new link. */
export async function resetInvite(form: FormData): Promise<void> {
  const company = await companyOf(form);
  if (company !== null) await newInvite(company.workspaceId);
  const back = textOf(form, 'back');
  redirect(PAGES.has(back) ? back : '/home');
}
