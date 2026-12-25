'use server';

import { redirect } from 'next/navigation';
import { AssistantUpdate } from '@eara/core';
import { type FormState, failed, SWITCHED, textOf } from '@web/common/utils/form.ts';
import { readBriefingHour } from '@web/common/utils/time.ts';
import { companyOf } from '@web/data/membership.ts';
import { apiNoContent } from '@web/lib/api.ts';
import { messageFor } from '@web/lib/errors.ts';

export async function agreeHowEaraWorks(_: FormState, form: FormData): Promise<FormState> {
  const update = AssistantUpdate.safeParse({
    role: textOf(form, 'role'),
    languages: [textOf(form, 'language')],
    briefingHour: readBriefingHour(textOf(form, 'briefingHour')),
  });
  if (!update.success) return failed('Give Eara a role, in a few words.');

  const company = await companyOf(form);
  if (company === null) return failed(SWITCHED);
  const { workspaceId } = company;
  try {
    await apiNoContent('/assistant', { method: 'PUT', body: update.data, workspaceId });
  } catch (error) {
    return failed(messageFor(error));
  }
  redirect('/onboarding/team');
}
