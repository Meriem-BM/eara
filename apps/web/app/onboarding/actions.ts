'use server';

import { redirect } from 'next/navigation';
import { NewWorkspace, WorkspaceCreated } from '@eara/core';
import {
  ASSISTANT_NAME,
  DEFAULT_BRIEFING_HOUR,
  DEFAULT_ROLE,
} from '@web/common/constants/assistant.ts';
import { type FormState, failed, textOf } from '@web/common/utils/form.ts';
import { openCompany } from '@web/data/membership.ts';
import { api } from '@web/lib/api.ts';
import { messageFor } from '@web/lib/errors.ts';

/** Creates the company, with Eara on its team. How Eara works is theirs to change afterwards. */
export async function hire(_: FormState, form: FormData): Promise<FormState> {
  const workspace = NewWorkspace.safeParse({
    companyName: textOf(form, 'companyName'),
    yourName: textOf(form, 'yourName'),
    assistant: {
      name: ASSISTANT_NAME,
      role: DEFAULT_ROLE,
      languages: [textOf(form, 'language')],
      timezone: textOf(form, 'timezone'),
      briefingHour: DEFAULT_BRIEFING_HOUR,
    },
  });
  if (!workspace.success) return failed('Write your name and your company’s first.');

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
