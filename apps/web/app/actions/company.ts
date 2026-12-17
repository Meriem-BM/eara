'use server';

import { redirect } from 'next/navigation';
import { textOf } from '@web/common/utils/form.ts';
import { openCompany } from '@web/data/membership.ts';

export async function switchCompany(form: FormData): Promise<void> {
  await openCompany(textOf(form, 'workspaceId'));
  redirect('/home');
}
