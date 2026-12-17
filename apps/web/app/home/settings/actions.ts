'use server';

import { revalidatePath } from 'next/cache';
import { AssistantUpdate } from '@eara/core';
import { assistantFields } from '@web/common/utils/assistant-form.ts';
import { type FormState, failed, succeeded } from '@web/common/utils/form.ts';
import { requireMembership } from '@web/data/membership.ts';
import { apiNoContent } from '@web/lib/api.ts';
import { hasStatus } from '@web/lib/errors.ts';

export async function saveSettings(_: FormState, form: FormData): Promise<FormState> {
  const update = AssistantUpdate.safeParse(assistantFields(form, 'settings'));
  if (!update.success) return failed('Check the name, role and time zone.');

  const { workspaceId } = await requireMembership();
  try {
    await apiNoContent('/assistant', { method: 'PUT', body: update.data, workspaceId });
  } catch (error) {
    if (!hasStatus(error, 403)) throw error;
    return failed('Only the person who hired the assistant can change it.');
  }
  revalidatePath('/home', 'layout');
  return succeeded('Saved');
}
