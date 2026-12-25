'use server';

import { redirect } from 'next/navigation';
import { JoinBody, WorkspaceCreated } from '@eara/core';
import { type FormState, failed, textOf } from '@web/common/utils/form.ts';
import { openCompany } from '@web/data/membership.ts';
import { api } from '@web/lib/api.ts';
import { messageFor } from '@web/lib/errors.ts';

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
    const expired = 'This invite link has expired or was reset. Ask for a new one.';
    return failed(messageFor(error, { not_found: expired }));
  }
  redirect('/onboarding/channel');
}
