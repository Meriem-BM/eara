'use server';

import { NewWorkspace, WorkspaceCreated } from '@eara/core';
import { redirect } from 'next/navigation';
import { api } from '../../lib/api.ts';
import { messageFor } from '../../lib/messages.ts';

export interface FormState {
  error: string | null;
}

const text = (form: FormData, name: string) => String(form.get(name) ?? '');

/** Creates the company and hires its assistant, then on to the interview. */
export async function hire(_: FormState, form: FormData): Promise<FormState> {
  const briefing = text(form, 'briefingHour');
  const parsed = NewWorkspace.safeParse({
    companyName: text(form, 'companyName'),
    yourName: text(form, 'yourName'),
    assistant: {
      name: text(form, 'assistantName'),
      role: text(form, 'assistantRole'),
      languages: [text(form, 'language')],
      timezone: text(form, 'timezone'),
      briefingHour: briefing === 'none' ? null : Number(briefing),
    },
  });
  if (!parsed.success) return { error: 'Some fields look wrong. Check them and try again.' };
  try {
    await api(WorkspaceCreated, '/workspaces', { method: 'POST', body: parsed.data });
  } catch (error) {
    return { error: messageFor(error) };
  }
  redirect('/start/interview');
}
