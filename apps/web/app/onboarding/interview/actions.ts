'use server';

import { redirect } from 'next/navigation';
import { InterviewAnswer, InterviewStatus } from '@eara/core';
import { type FormState, failed, SWITCHED, textOf } from '@web/common/utils/form.ts';
import { companyOf } from '@web/data/membership.ts';
import { api } from '@web/lib/api.ts';
import { ApiError, messageFor } from '@web/lib/errors.ts';

export async function saveAnswer(_: FormState, form: FormData): Promise<FormState> {
  const company = await companyOf(form);
  if (company === null) return failed(SWITCHED);
  const answer = InterviewAnswer.safeParse({
    step: Number(form.get('step')),
    text: textOf(form, 'text'),
  });
  if (!answer.success) return failed('Write an answer first, or finish later.');

  try {
    await api(InterviewStatus, '/interview/answer', {
      // Going back to one they gave replaces it.
      method: form.has('correcting') ? 'PUT' : 'POST',
      workspaceId: company.workspaceId,
      body: answer.data,
    });
  } catch (error) {
    // A double click, or another tab, already answered: show where the interview is now.
    const alreadyAnswered = error instanceof ApiError && error.code === 'conflict';
    if (!alreadyAnswered) return failed(messageFor(error));
  }
  redirect('/onboarding/interview');
}
