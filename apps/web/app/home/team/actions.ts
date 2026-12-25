'use server';

import { redirect } from 'next/navigation';
import { companyOf } from '@web/data/membership.ts';
import { newInvite } from '@web/data/team.ts';

export async function resetInvite(form: FormData): Promise<void> {
  const company = await companyOf(form);
  if (company !== null) await newInvite(company.workspaceId);
  redirect('/home/team');
}
