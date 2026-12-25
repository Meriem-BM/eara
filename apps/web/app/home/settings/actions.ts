'use server';

import { revalidatePath } from 'next/cache';
import { AssistantUpdate } from '@eara/core';
import { assistantFields } from '@web/common/utils/assistant-form.ts';
import { type FormState, failed, SWITCHED, succeeded } from '@web/common/utils/form.ts';
import { companyOf } from '@web/data/membership.ts';
import { apiNoContent } from '@web/lib/api.ts';
import { messageFor } from '@web/lib/errors.ts';

export async function saveSettings(_: FormState, form: FormData): Promise<FormState> {
  const update = AssistantUpdate.safeParse(assistantFields(form, 'settings'));
  if (!update.success) return failed('Check the role and time zone.');

  const company = await companyOf(form);
  if (company === null) return failed(SWITCHED);
  const { workspaceId } = company;
  try {
    await apiNoContent('/assistant', { method: 'PUT', body: update.data, workspaceId });
  } catch (error) {
    const forbidden = 'Only the person who hired the assistant can change it.';
    return failed(messageFor(error, { forbidden }));
  }
  revalidatePath('/home', 'layout');
  return succeeded('Saved');
}
