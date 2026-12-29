'use server';

import { revalidatePath } from 'next/cache';
import { InviteByEmail } from '@eara/core';
import { type FormState, failed, SWITCHED, succeeded, textOf } from '@web/common/utils/form.ts';
import { companyOf, shownCompany } from '@web/data/membership.ts';
import { newInvite } from '@web/data/team.ts';
import { apiNoContent } from '@web/lib/api.ts';
import { messageFor } from '@web/lib/errors.ts';

const PAGE = '/home/team';

export async function resetInvite(form: FormData): Promise<void> {
  const { workspaceId } = await shownCompany(form, PAGE);
  await newInvite(workspaceId);
  revalidatePath(PAGE);
}

export async function inviteByEmail(_: FormState, form: FormData): Promise<FormState> {
  const invite = InviteByEmail.safeParse({ email: textOf(form, 'email').trim() });
  if (!invite.success) return failed('Write their email address first.');
  const company = await companyOf(form);
  if (company === null) return failed(SWITCHED);

  try {
    const { workspaceId } = company;
    await apiNoContent('/invite/email', { method: 'POST', workspaceId, body: invite.data });
  } catch (error) {
    return failed(messageFor(error));
  }
  return succeeded(`Eara is writing to ${invite.data.email}`);
}
