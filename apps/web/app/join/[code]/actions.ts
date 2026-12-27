'use server';

import { redirect } from 'next/navigation';
import { InviteByEmail, JoinBody, WorkspaceCreated } from '@eara/core';
import { type FormState, failed, succeeded, textOf } from '@web/common/utils/form.ts';
import { openCompany } from '@web/data/membership.ts';
import { api, postSignedOut } from '@web/lib/api.ts';
import { messageFor } from '@web/lib/errors.ts';

const EXPIRED = 'This invite link has expired or was reset. Ask for a new one.';

export async function join(_: FormState, form: FormData): Promise<FormState> {
  const code = textOf(form, 'code');
  const person = JoinBody.safeParse({ yourName: textOf(form, 'yourName') });
  if (!person.success || code === '') return failed('Write your name first.');

  try {
    const { workspaceId } = await api(WorkspaceCreated, `/join/${encodeURIComponent(code)}`, {
      method: 'POST',
      body: person.data,
    });
    await openCompany(workspaceId);
  } catch (error) {
    return failed(messageFor(error, { not_found: EXPIRED }));
  }
  redirect('/onboarding/meeting');
}

/** Eara emails them their own way in: the shared link alone can't open an account. */
export async function askToJoin(_: FormState, form: FormData): Promise<FormState> {
  const code = textOf(form, 'code');
  const invite = InviteByEmail.safeParse({ email: textOf(form, 'email').trim() });
  if (!invite.success) return failed('Write your email address first.');

  try {
    await postSignedOut(`/join/${encodeURIComponent(code)}/email`, invite.data);
  } catch (error) {
    const full = 'Too many people asked today. Try again tomorrow, or ask your team’s owner.';
    return failed(messageFor(error, { not_found: EXPIRED, limit_reached: full }));
  }
  return succeeded(`Check your inbox. Eara is writing to ${invite.data.email}`);
}
