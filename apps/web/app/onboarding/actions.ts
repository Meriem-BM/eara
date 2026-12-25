'use server';

import { redirect } from 'next/navigation';
import { NewWorkspace, WorkspaceCreated } from '@eara/core';
import { assistantFields } from '@web/common/utils/assistant-form.ts';
import { type FormState, failed, textOf } from '@web/common/utils/form.ts';
import { openCompany } from '@web/data/membership.ts';
import { api } from '@web/lib/api.ts';
import { messageFor } from '@web/lib/errors.ts';

/** Creates the company and hires its assistant. */
export async function hire(_: FormState, form: FormData): Promise<FormState> {
  const workspace = NewWorkspace.safeParse({
    companyName: textOf(form, 'companyName'),
    yourName: textOf(form, 'yourName'),
    assistant: assistantFields(form, 'hire'),
  });
  if (!workspace.success) return failed('Some fields look wrong. Check them and try again.');

  try {
    const { workspaceId } = await api(WorkspaceCreated, '/workspaces', {
      method: 'POST',
      body: workspace.data,
    });
    await openCompany(workspaceId);
  } catch (error) {
    return failed(messageFor(error));
  }
  redirect('/onboarding/interview');
}
